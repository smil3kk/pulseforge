import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import { createDefaultProfile, createDemoSeedData } from '../data/seedData';
import { cloneWorkoutPlanForDuplication } from '../data/workoutPlanTemplates';
import type {
  ActivityLevel,
  AutoScheduleConfig,
  AutopilotState,
  CalendarDayOverride,
  ChatMessage,
  ChatRole,
  DailyCalorieAdjustment,
  DailyDayType,
  DailyHydration,
  DayType,
  ExerciseLibraryItem,
  ExerciseStat,
  FavoriteMeal,
  MacroTargets,
  MealEntry,
  MuscleGroup,
  NeonThemeId,
  PrimaryGoal,
  QuickMacroCategory,
  QuickMacroProduct,
  SleepLog,
  SupplementKey,
  SurplusSpreadDays,
  TrainingCalendarState,
  UserGender,
  UserProfile,
  WeightLog,
  WorkoutAdaptation,
  WorkoutPlan,
} from '../types/app';
import {
  clampRestDayCalorieAdjustment,
  createDefaultDailyDayType,
  deriveDefaultRestMacros,
  getNextWorkoutIndex,
  normalizeDailyDayType,
  normalizeDayType,
  normalizeWorkoutIndex,
  resolveProfileDualMacros,
  sanitizeMacroTargets,
} from '../utils/dayType';
import {
  buildSurplusSpreadPlan,
  normalizeDailyCalorieAdjustment,
} from '../utils/calorieBalance';
import {
  createDeloadModeState,
  createInactiveDeloadModeState,
  normalizeDeloadModeState,
} from '../utils/plateauDeload';
import {
  buildAutopilotState,
  calculateScienceBackedMacros,
  normalizeAutopilotState,
  shouldRunWeeklyAutopilotRecalc,
} from '../utils/autopilot';
import { sanitizeTechnicalNote } from '../utils/exerciseNotes';
import {
  encodeEquipmentInCue,
  extractEquipmentFromCue,
  inferExerciseEquipment,
} from '../utils/exerciseClassifier';
import { applyLoggedSetToStat, normalizeExerciseKey } from '../utils/exerciseStats';
import {
  buildCopiedMealForToday,
  buildFavoriteInputFromMeal,
  buildFavoriteMealKey,
  buildMealInputFromFavorite,
  findFavoriteForMeal,
  getYesterdayDateKey,
} from '../utils/foodHelpers';
import {
  clampWaterMl,
  createCaffeineLogEntry,
  createDefaultDailyHydration,
  createWpcMealInput,
  MAX_CAFFEINE_LOGS_PER_DAY,
  normalizeDailyHydration,
} from '../utils/hydration';
import {
  normalizeDateKey,
  normalizeIntensityLevel,
  normalizeMealSource,
  normalizeMealType,
  normalizeSleepSource,
  safeFiniteNumber,
  sanitizeAdaptedExercises,
  sanitizeMealIngredients,
  sanitizeWorkoutDays,
  stripUndefinedDeep,
} from '../utils/firestoreSanitize';
import { getTodayDateKey } from '../utils/nutrition';
import {
  applyNeonThemeToDom,
  getStoredNeonTheme,
  normalizeNeonTheme,
  saveStoredNeonTheme,
} from '../utils/neonTheme';
import { clampSteps } from '../utils/steps';
import {
  CALENDAR_STORE_DOC_ID,
  createDefaultTrainingCalendarState,
  sanitizeTrainingCalendarState,
} from '../utils/trainingCalendar';
import { clampWeightKg } from '../utils/weightProgress';
import { makeSafeId } from '../utils/workout';

const DEMO_STORAGE_KEY = 'formaai_demo_state_v2';

interface DemoState {
  profile: UserProfile;
  plans: WorkoutPlan[];
  meals: MealEntry[];
  sleepLogs: SleepLog[];
  adaptations: Record<string, WorkoutAdaptation>;
  dailySteps: Record<string, number>;
  dailyHydration: Record<string, DailyHydration>;
  dailyDayTypes: Record<string, DailyDayType>;
  dailyCalorieAdjustments: Record<string, DailyCalorieAdjustment>;
  customExercises: ExerciseLibraryItem[];
  customQuickProducts: QuickMacroProduct[];
  favoriteMeals: FavoriteMeal[];
  chatMessages: ChatMessage[];
  exerciseStats: Record<string, ExerciseStat>;
  weightLogs: WeightLog[];
  exerciseNotes: Record<string, string>;
  trainingCalendar: TrainingCalendarState;
}

const VALID_ACTIVITY_LEVELS = new Set<ActivityLevel>(['niska', 'srednia', 'wysoka', 'bardzo_wysoka']);
const VALID_PRIMARY_GOALS = new Set<PrimaryGoal>(['redukcja', 'utrzymanie', 'masa']);
const VALID_QUICK_MACRO_CATEGORIES = new Set<QuickMacroCategory>(['protein', 'carbs', 'fat']);
const VALID_MUSCLE_GROUPS = new Set<MuscleGroup>([
  'klatka',
  'plecy',
  'barki',
  'biceps',
  'triceps',
  'kaptury',
  'przedramie',
  'brzuch',
  'nogi',
  'kardio',
]);

function normalizeProfileDefaults(raw: Partial<UserProfile>, uid: string, fallbackEmail = ''): UserProfile {
  const defaults = createDefaultProfile(uid, raw.displayName || 'Sportowiec', raw.email || fallbackEmail);
  const gender: UserGender = raw.gender === 'kobieta' ? 'kobieta' : 'mezczyzna';
  const activityLevel: ActivityLevel =
    raw.activityLevel && VALID_ACTIVITY_LEVELS.has(raw.activityLevel)
      ? raw.activityLevel
      : defaults.activityLevel;
  const primaryGoal: PrimaryGoal =
    raw.primaryGoal && VALID_PRIMARY_GOALS.has(raw.primaryGoal)
      ? raw.primaryGoal
      : defaults.primaryGoal;

  const activeDayIndex = safeFiniteNumber(raw.activeDayIndex, 0, 0, 13, 0);
  const nextWorkoutIndex =
    raw.nextWorkoutIndex !== undefined && Number.isFinite(Number(raw.nextWorkoutIndex))
      ? safeFiniteNumber(raw.nextWorkoutIndex, activeDayIndex, 0, 13, 0)
      : activeDayIndex;
  const { trainingMacros, restMacros } = resolveProfileDualMacros(raw);
  const restDayCalorieAdjustment = clampRestDayCalorieAdjustment(
    restMacros.calories - trainingMacros.calories
  );

  const safeDisplayName =
    String(raw.displayName || defaults.displayName).trim().slice(0, 80) || defaults.displayName;
  const rawEmail = String(raw.email || fallbackEmail || defaults.email).trim().slice(0, 160);
  const safeEmail = rawEmail.length >= 3 ? rawEmail : defaults.email;

  return {
    ...defaults,
    ...raw,
    userId: String(raw.userId || uid),
    displayName: safeDisplayName,
    email: safeEmail,
    dailyCaloriesGoal: trainingMacros.calories,
    proteinGoal: trainingMacros.protein,
    carbsGoal: trainingMacros.carbs,
    fatGoal: trainingMacros.fat,
    trainingMacros,
    restMacros,
    sleepHoursGoal: safeFiniteNumber(raw.sleepHoursGoal, defaults.sleepHoursGoal, 4, 14, 1),
    activePlanId: typeof raw.activePlanId === 'string' ? raw.activePlanId.slice(0, 128) : '',
    activeDayIndex,
    nextWorkoutIndex,
    restDayCalorieAdjustment,
    gender,
    age: safeFiniteNumber(raw.age, defaults.age, 14, 100, 0),
    heightCm: safeFiniteNumber(raw.heightCm, defaults.heightCm, 120, 240, 0),
    weightKg: safeFiniteNumber(raw.weightKg, defaults.weightKg, 30, 300, 1),
    activityLevel,
    primaryGoal,
    dailyStepsGoal: safeFiniteNumber(raw.dailyStepsGoal, defaults.dailyStepsGoal, 1000, 50000, 0),
    includeStepsInCalorieBudget: Boolean(raw.includeStepsInCalorieBudget),
    neonTheme: raw.neonTheme ? normalizeNeonTheme(raw.neonTheme) : getStoredNeonTheme(),
    ...(raw.deloadMode ? { deloadMode: normalizeDeloadModeState(raw.deloadMode) } : {}),
    autopilotEnabled: Boolean(raw.autopilotEnabled),
    ...(raw.autopilotState
      ? { autopilotState: normalizeAutopilotState(raw.autopilotState, getTodayDateKey()) }
      : {}),
  };
}

function loadDemoState(): DemoState {
  const seed = createDemoSeedData();
  const baseDemo: DemoState = {
    profile: { ...seed.profile, activePlanId: '' },
    plans: [],
    meals: seed.meals,
    sleepLogs: seed.sleepLogs,
    adaptations: seed.adaptations,
    dailySteps: seed.dailySteps,
    dailyHydration: seed.dailyHydration,
    dailyDayTypes: seed.dailyDayTypes,
    dailyCalorieAdjustments: seed.dailyCalorieAdjustments,
    customExercises: seed.customExercises,
    customQuickProducts: seed.customQuickProducts,
    favoriteMeals: seed.favoriteMeals,
    chatMessages: seed.chatMessages,
    exerciseStats: seed.exerciseStats,
    weightLogs: seed.weightLogs,
    exerciseNotes: seed.exerciseNotes,
    trainingCalendar: createDefaultTrainingCalendarState(),
  };
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DemoState> & { plan?: WorkoutPlan };
      if (parsed && parsed.profile && Array.isArray(parsed.meals)) {
        const storedPlans = Array.isArray(parsed.plans)
          ? parsed.plans
          : [];
        return {
          profile: normalizeProfileDefaults(parsed.profile, seed.profile.userId, seed.profile.email),
          plans: storedPlans,
          meals: parsed.meals,
          sleepLogs: Array.isArray(parsed.sleepLogs) ? parsed.sleepLogs : seed.sleepLogs,
          adaptations: parsed.adaptations && typeof parsed.adaptations === 'object' ? parsed.adaptations : {},
          dailySteps:
            parsed.dailySteps && typeof parsed.dailySteps === 'object'
              ? { ...seed.dailySteps, ...parsed.dailySteps }
              : seed.dailySteps,
          dailyHydration:
            parsed.dailyHydration && typeof parsed.dailyHydration === 'object'
              ? { ...seed.dailyHydration, ...parsed.dailyHydration }
              : seed.dailyHydration,
          dailyDayTypes:
            parsed.dailyDayTypes && typeof parsed.dailyDayTypes === 'object'
              ? { ...seed.dailyDayTypes, ...parsed.dailyDayTypes }
              : seed.dailyDayTypes,
          dailyCalorieAdjustments:
            parsed.dailyCalorieAdjustments && typeof parsed.dailyCalorieAdjustments === 'object'
              ? { ...parsed.dailyCalorieAdjustments }
              : {},
          customExercises: Array.isArray(parsed.customExercises) ? parsed.customExercises : [],
          customQuickProducts: Array.isArray(parsed.customQuickProducts)
            ? parsed.customQuickProducts
            : [],
          favoriteMeals: Array.isArray(parsed.favoriteMeals) ? parsed.favoriteMeals : [],
          chatMessages: Array.isArray(parsed.chatMessages) ? parsed.chatMessages : [],
          exerciseStats:
            parsed.exerciseStats && typeof parsed.exerciseStats === 'object'
              ? { ...seed.exerciseStats, ...parsed.exerciseStats }
              : seed.exerciseStats,
          weightLogs: Array.isArray(parsed.weightLogs) ? parsed.weightLogs : seed.weightLogs,
          exerciseNotes:
            parsed.exerciseNotes && typeof parsed.exerciseNotes === 'object'
              ? { ...seed.exerciseNotes, ...parsed.exerciseNotes }
              : seed.exerciseNotes,
          trainingCalendar: sanitizeTrainingCalendarState(parsed.trainingCalendar),
        };
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return baseDemo;
}

export function useAppData() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [verificationTick, setVerificationTick] = useState(0);
  const [authReady, setAuthReady] = useState(false);
  const [isDemoMode, setIsDemoMode] = useState(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('autostart') === '1';
  });

  const [demoState, setDemoState] = useState<DemoState>(() => loadDemoState());

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [workoutPlans, setWorkoutPlans] = useState<WorkoutPlan[]>([]);
  const [workoutPlansLoaded, setWorkoutPlansLoaded] = useState(false);
  const [meals, setMeals] = useState<MealEntry[]>([]);
  const [sleepLogs, setSleepLogs] = useState<SleepLog[]>([]);
  const [adaptations, setAdaptations] = useState<Record<string, WorkoutAdaptation>>({});
  const [firestoreDailySteps, setFirestoreDailySteps] = useState<Record<string, number>>({});
  const [firestoreTodayHydration, setFirestoreTodayHydration] = useState<DailyHydration | null>(null);
  const [firestoreDailyDayTypes, setFirestoreDailyDayTypes] = useState<Record<string, DailyDayType>>({});
  const [firestoreTodayDayType, setFirestoreTodayDayType] = useState<DailyDayType | null>(null);
  const [hasExplicitTodayDayType, setHasExplicitTodayDayType] = useState(false);
  const [firestoreTrainingCalendar, setFirestoreTrainingCalendar] = useState<TrainingCalendarState>(() =>
    createDefaultTrainingCalendarState()
  );
  const [firestoreCalorieAdjustments, setFirestoreCalorieAdjustments] = useState<
    Record<string, DailyCalorieAdjustment>
  >({});
  const [customExercises, setCustomExercises] = useState<ExerciseLibraryItem[]>([]);
  const [customQuickProducts, setCustomQuickProducts] = useState<QuickMacroProduct[]>([]);
  const [favoriteMeals, setFavoriteMeals] = useState<FavoriteMeal[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [exerciseStats, setExerciseStats] = useState<Record<string, ExerciseStat>>({});
  const [weightLogs, setWeightLogs] = useState<WeightLog[]>([]);
  const [exerciseNotes, setExerciseNotes] = useState<Record<string, string>>({});
  const [dataLoading, setDataLoading] = useState(false);
  const bootstrapPromiseRef = useRef<Promise<void> | null>(null);
  const pendingAutopilotWriteRef = useRef<{
    expectedEnabled: boolean;
    optimisticPatch: Partial<UserProfile>;
    expiresAtMs: number;
  } | null>(null);
  const pendingDayTypeWriteRef = useRef<{
    dateKey: string;
    expectedDayType: DayType;
    expiresAtMs: number;
  } | null>(null);

  const [todayKey, setTodayKey] = useState<string>(() => getTodayDateKey());

  // Keep todayKey automatically synchronized if the app stays open across midnight
  useEffect(() => {
    const syncDateKey = () => {
      const latest = getTodayDateKey();
      setTodayKey((prev) => (prev === latest ? prev : latest));
    };
    const intervalId = window.setInterval(syncDateKey, 60_000);
    window.addEventListener('focus', syncDateKey);
    document.addEventListener('visibilitychange', syncDateKey);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', syncDateKey);
      document.removeEventListener('visibilitychange', syncDateKey);
    };
  }, []);

  // Persist demo changes to localStorage when in demo mode
  useEffect(() => {
    if (!isDemoMode) return;
    try {
      localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(demoState));
    } catch {
      // Ignore storage quota errors
    }
  }, [demoState, isDemoMode]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        setIsDemoMode(false);
      }
    });
    return () => unsub();
  }, []);

  const isVerifiedFirebaseUser = Boolean(firebaseUser && firebaseUser.emailVerified);

  // Bootstrap & listen to Firestore when signed in with a verified account
  useEffect(() => {
    if (!authReady || isDemoMode || !firebaseUser || !firebaseUser.emailVerified) {
      return;
    }

    const uid = firebaseUser.uid;
    let active = true;
    setDataLoading(true);

    const userDocRef = doc(db, 'users', uid);

    // Ensure profile exists before subcollection writes (zero forced workout plans)
    const bootstrapUserDocs = async () => {
      const currentPath = `users/${uid}`;
      try {
        const snap = await getDoc(userDocRef);
        if (!snap.exists()) {
          const safeEmail =
            firebaseUser.email && firebaseUser.email.trim().length >= 3
              ? firebaseUser.email.trim()
              : 'user@formaai.pl';
          const defaultProf = createDefaultProfile(
            uid,
            firebaseUser.displayName || safeEmail.split('@')[0] || 'Sportowiec',
            safeEmail
          );
          await setDoc(
            userDocRef,
            stripUndefinedDeep({
              ...defaultProf,
              activePlanId: '',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        }
      } catch (error) {
        if (active) {
          handleFirestoreError(error, OperationType.WRITE, currentPath);
        }
      }
    };

    const bootPromise = bootstrapUserDocs().catch(() => {
      // Błąd bootstrapu został już zalogowany przez handleFirestoreError.
    });
    bootstrapPromiseRef.current = bootPromise;

    const unsubProfile = onSnapshot(
      userDocRef,
      (snap) => {
        if (!active) return;
        const pending = pendingAutopilotWriteRef.current;
        const isPendingActive = Boolean(pending && Date.now() < pending.expiresAtMs);

        if (snap.exists()) {
          const d = snap.data() as Partial<UserProfile>;
          const normalized = normalizeProfileDefaults(d, uid, firebaseUser.email || '');
          if (isPendingActive && pending) {
            if (Boolean(d.autopilotEnabled) === pending.expectedEnabled && !snap.metadata.hasPendingWrites) {
              pendingAutopilotWriteRef.current = null;
              setProfile(normalized);
            } else if (Boolean(d.autopilotEnabled) !== pending.expectedEnabled) {
              setProfile({
                ...normalized,
                ...pending.optimisticPatch,
                autopilotEnabled: pending.expectedEnabled,
              });
            } else {
              setProfile(normalized);
            }
          } else {
            if (pending && Date.now() >= pending.expiresAtMs) {
              pendingAutopilotWriteRef.current = null;
            }
            setProfile(normalized);
          }
        } else {
          // Graceful fallback while initial bootstrap document is being created
          const safeEmail =
            firebaseUser.email && firebaseUser.email.trim().length >= 3
              ? firebaseUser.email.trim()
              : 'user@formaai.pl';
          const fallback = normalizeProfileDefaults(
            {
              displayName: firebaseUser.displayName || safeEmail.split('@')[0] || 'Sportowiec',
              email: safeEmail,
            },
            uid,
            safeEmail
          );
          setProfile(
            isPendingActive && pending
              ? { ...fallback, ...pending.optimisticPatch, autopilotEnabled: pending.expectedEnabled }
              : fallback
          );
        }
        setDataLoading(false);
      },
      (error) => {
        if (active) handleFirestoreError(error, OperationType.GET, `users/${uid}`);
      }
    );

    const plansPath = `users/${uid}/workoutPlans`;
    const plansQuery = query(collection(db, plansPath), where('userId', '==', uid), limit(50));
    const unsubPlans = onSnapshot(
      plansQuery,
      (snap) => {
        if (!active) return;
        let foundCalendarDoc = false;
        const list: WorkoutPlan[] = [];
        for (const docSnap of snap.docs) {
          const d = docSnap.data();
          if (docSnap.id === CALENDAR_STORE_DOC_ID) {
            foundCalendarDoc = true;
            const firstEntry = Array.isArray(d.days) && d.days.length > 0 ? d.days[0] : null;
            setFirestoreTrainingCalendar(
              sanitizeTrainingCalendarState(
                firstEntry && typeof firstEntry === 'object' ? firstEntry : null,
                todayKey
              )
            );
            continue;
          }
          const cleanedDays = sanitizeWorkoutDays(d.days);
          const createdAtMs = d.createdAt?.toMillis ? d.createdAt.toMillis() : 0;
          const updatedAtMs = d.updatedAt?.toMillis ? d.updatedAt.toMillis() : createdAtMs;
          list.push({
            id: docSnap.id,
            userId: String(d.userId || uid),
            name: String(d.name || 'Mój plan').trim().slice(0, 100) || 'Mój plan',
            notes: String(d.notes || '').slice(0, 600),
            days: cleanedDays,
            createdAtMs,
            updatedAtMs,
          });
        }
        if (!foundCalendarDoc) {
          setFirestoreTrainingCalendar(createDefaultTrainingCalendarState(todayKey));
        }
        list.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
        setWorkoutPlans(list);
        setWorkoutPlansLoaded(true);
      },
      (error) => {
        if (active) {
          setWorkoutPlansLoaded(true);
          handleFirestoreError(error, OperationType.LIST, plansPath);
        }
      }
    );

    const mealsPath = `users/${uid}/meals`;
    const mealsQuery = query(collection(db, mealsPath), where('userId', '==', uid), limit(250));
    const unsubMeals = onSnapshot(
      mealsQuery,
      (snap) => {
        if (!active) return;
        const list: MealEntry[] = snap.docs
          .map((docSnap) => {
            const d = docSnap.data();
            return {
              id: docSnap.id,
              userId: String(d.userId || uid),
              dateKey: normalizeDateKey(d.dateKey, todayKey),
              mealType: normalizeMealType(d.mealType),
              title: String(d.title || 'Posiłek'),
              rawInput: String(d.rawInput || ''),
              source: normalizeMealSource(d.source),
              ingredients: sanitizeMealIngredients(d.ingredients),
              totalCalories: safeFiniteNumber(d.totalCalories, 0, 0, 10000, 0),
              totalProtein: safeFiniteNumber(d.totalProtein, 0, 0, 600, 1),
              totalCarbs: safeFiniteNumber(d.totalCarbs, 0, 0, 1200, 1),
              totalFat: safeFiniteNumber(d.totalFat, 0, 0, 500, 1),
              aiNotes: String(d.aiNotes || ''),
              createdAtMs: d.createdAt?.toMillis ? d.createdAt.toMillis() : Date.now(),
            } as MealEntry;
          })
          .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
        setMeals(list);
      },
      (error) => {
        if (active) handleFirestoreError(error, OperationType.LIST, mealsPath);
      }
    );

    const sleepPath = `users/${uid}/sleepLogs`;
    const sleepQuery = query(collection(db, sleepPath), where('userId', '==', uid), limit(90));
    const unsubSleep = onSnapshot(
      sleepQuery,
      (snap) => {
        if (!active) return;
        const list: SleepLog[] = snap.docs
          .map((docSnap) => {
            const d = docSnap.data();
            return {
              id: docSnap.id,
              userId: String(d.userId || uid),
              dateKey: normalizeDateKey(d.dateKey, todayKey),
              bedTime: String(d.bedTime || '23:00'),
              wakeTime: String(d.wakeTime || '07:00'),
              durationHours: safeFiniteNumber(d.durationHours, 7, 0, 24, 1),
              feeling: String(d.feeling || ''),
              source: normalizeSleepSource(d.source),
              recoveryScore: safeFiniteNumber(d.recoveryScore, 7, 1, 10, 0),
              aiSummary: String(d.aiSummary || ''),
              trainingRecommendation: String(d.trainingRecommendation || ''),
              createdAtMs: d.createdAt?.toMillis ? d.createdAt.toMillis() : Date.now(),
            } as SleepLog;
          })
          .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
        setSleepLogs(list);
      },
      (error) => {
        if (active) handleFirestoreError(error, OperationType.LIST, sleepPath);
      }
    );

    const adaptPath = `users/${uid}/workoutAdaptations`;
    const adaptQuery = query(collection(db, adaptPath), where('userId', '==', uid), limit(365));
    const unsubAdapt = onSnapshot(
      adaptQuery,
      (snap) => {
        if (!active) return;
        const map: Record<string, WorkoutAdaptation> = {};
        for (const docSnap of snap.docs) {
          const d = docSnap.data();
          const normalizedKey = normalizeDateKey(d.dateKey || docSnap.id, todayKey);
          map[docSnap.id] = {
            id: docSnap.id,
            userId: String(d.userId || uid),
            dateKey: normalizedKey,
            baseDayName: String(d.baseDayName || ''),
            intensityLevel: normalizeIntensityLevel(d.intensityLevel),
            rationale: String(d.rationale || ''),
            nutritionContext: String(d.nutritionContext || ''),
            sleepContext: String(d.sleepContext || ''),
            adaptedExercises: sanitizeAdaptedExercises(d.adaptedExercises),
            status: d.status === 'accepted' || d.status === 'completed' ? d.status : 'proposed',
          };
        }
        setAdaptations(map);
      },
      (error) => {
        if (active) handleFirestoreError(error, OperationType.LIST, adaptPath);
      }
    );

    const stepsPath = `users/${uid}/dailySteps`;
    const stepsQuery = query(
      collection(db, stepsPath),
      where('userId', '==', uid),
      limit(365)
    );
    const unsubSteps = onSnapshot(
      stepsQuery,
      (snap) => {
        if (!active) return;
        const map: Record<string, number> = {};
        snap.docs.forEach((docSnap) => {
          const d = docSnap.data();
          const key = normalizeDateKey(d.dateKey || docSnap.id, todayKey);
          map[key] = clampSteps(Number(d.steps) || 0);
        });
        setFirestoreDailySteps(map);
      },
      (error) => {
        if (active) handleFirestoreError(error, OperationType.LIST, stepsPath);
      }
    );

    const hydrationPath = `users/${uid}/dailyHydration/${todayKey}`;
    const hydrationDocRef = doc(db, 'users', uid, 'dailyHydration', todayKey);
    const unsubHydration = onSnapshot(
      hydrationDocRef,
      (snap) => {
        if (!active) return;
        if (snap.exists()) {
          const d = snap.data() as Partial<DailyHydration>;
          setFirestoreTodayHydration(normalizeDailyHydration(d, uid, todayKey));
        } else {
          setFirestoreTodayHydration(createDefaultDailyHydration(uid, todayKey));
        }
      },
      (error) => {
        if (active) handleFirestoreError(error, OperationType.GET, hydrationPath);
      }
    );

    const dayTypesPath = `users/${uid}/dailyDayTypes`;
    const dayTypesQuery = query(
      collection(db, dayTypesPath),
      where('userId', '==', uid),
      limit(60)
    );
    const unsubDayType = onSnapshot(
      dayTypesQuery,
      (snap) => {
        if (!active) return;
        const map: Record<string, DailyDayType> = {};
        snap.docs.forEach((docSnap) => {
          const d = docSnap.data() as Partial<DailyDayType>;
          const key = normalizeDateKey(d.dateKey || docSnap.id, todayKey);
          map[key] = normalizeDailyDayType(d, uid, key);
        });
        setFirestoreDailyDayTypes(map);
      },
      (error) => {
        if (active) handleFirestoreError(error, OperationType.LIST, dayTypesPath);
      }
    );

    // Direct listener for today's dayType so limit(60) never hides today's toggle state
    const todayDayTypePath = `users/${uid}/dailyDayTypes/${todayKey}`;
    const todayDayTypeDocRef = doc(db, 'users', uid, 'dailyDayTypes', todayKey);
    const unsubTodayDayType = onSnapshot(
      todayDayTypeDocRef,
      (snap) => {
        if (!active) return;
        setHasExplicitTodayDayType(snap.exists());
        const pending = pendingDayTypeWriteRef.current;
        const isPendingActive = Boolean(
          pending && pending.dateKey === todayKey && Date.now() < pending.expiresAtMs
        );
        const normalized = snap.exists()
          ? normalizeDailyDayType(snap.data() as Partial<DailyDayType>, uid, todayKey)
          : createDefaultDailyDayType(uid, todayKey);

        if (isPendingActive && pending) {
          if (normalized.dayType === pending.expectedDayType && !snap.metadata.hasPendingWrites) {
            pendingDayTypeWriteRef.current = null;
            setFirestoreTodayDayType(normalized);
          } else if (normalized.dayType !== pending.expectedDayType) {
            setFirestoreTodayDayType({
              ...normalized,
              dayType: pending.expectedDayType,
            });
          } else {
            setFirestoreTodayDayType(normalized);
          }
        } else {
          if (pending && (pending.dateKey !== todayKey || Date.now() >= pending.expiresAtMs)) {
            pendingDayTypeWriteRef.current = null;
          }
          setFirestoreTodayDayType(normalized);
        }
      },
      (error) => {
        if (active) handleFirestoreError(error, OperationType.GET, todayDayTypePath);
      }
    );

    const customExPath = `users/${uid}/customExercises`;
    const customExQuery = query(collection(db, customExPath), where('userId', '==', uid), limit(150));
    const unsubCustomExercises = onSnapshot(
      customExQuery,
      (snap) => {
        if (!active) return;
        const list: ExerciseLibraryItem[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          const rawGroup = String(d.muscleGroup || 'klatka') as MuscleGroup;
          const name = String(d.name || 'Własne ćwiczenie');
          const rawCue = String(d.cue || '');
          const { equipment: parsedEquipment, cleanCue } = extractEquipmentFromCue(rawCue);
          return {
            id: docSnap.id,
            userId: String(d.userId || uid),
            name,
            muscleGroup: VALID_MUSCLE_GROUPS.has(rawGroup) ? rawGroup : 'klatka',
            equipment: inferExerciseEquipment(name, rawCue, parsedEquipment),
            cue: cleanCue,
            defaultReps: String(d.defaultReps || '8-12'),
            defaultSets: Math.max(1, Math.min(20, Number(d.defaultSets) || 3)),
            defaultRestSec: Math.max(15, Math.min(600, Number(d.defaultRestSec) || 90)),
            isCustom: true,
          };
        });
        setCustomExercises(list);
      },
      (error) => {
        if (active) handleFirestoreError(error, OperationType.LIST, customExPath);
      }
    );

    const chatPath = `users/${uid}/chatMessages`;
    const chatQuery = query(collection(db, chatPath), where('userId', '==', uid), limit(150));
    const unsubChat = onSnapshot(
      chatQuery,
      (snap) => {
        if (!active) return;
        const list: ChatMessage[] = snap.docs
          .map((docSnap) => {
            const d = docSnap.data();
            const role: ChatRole = d.role === 'assistant' ? 'assistant' : 'user';
            return {
              id: docSnap.id,
              userId: String(d.userId || uid),
              role,
              content: String(d.content || ''),
              createdAtMs:
                typeof d.createdAtMs === 'number' && Number.isFinite(d.createdAtMs)
                  ? d.createdAtMs
                  : d.createdAt?.toMillis
                    ? d.createdAt.toMillis()
                    : Date.now(),
            };
          })
          .sort((a, b) => a.createdAtMs - b.createdAtMs);
        setChatMessages(list);
      },
      (error) => {
        if (active) handleFirestoreError(error, OperationType.LIST, chatPath);
      }
    );

    const statsPath = `users/${uid}/exerciseStats`;
    const statsQuery = query(collection(db, statsPath), where('userId', '==', uid), limit(150));
    const unsubExerciseStats = onSnapshot(
      statsQuery,
      (snap) => {
        if (!active) return;
        const map: Record<string, ExerciseStat> = {};
        for (const docSnap of snap.docs) {
          const d = docSnap.data();
          const exerciseKey = String(d.exerciseKey || docSnap.id);
          map[exerciseKey] = {
            userId: String(d.userId || uid),
            exerciseKey,
            exerciseName: String(d.exerciseName || 'Ćwiczenie'),
            lastWeightKg: safeFiniteNumber(d.lastWeightKg, 0, 0, 600, 2),
            lastReps: safeFiniteNumber(d.lastReps, 1, 1, 500, 0),
            lastDateKey: normalizeDateKey(d.lastDateKey, todayKey),
            prWeightKg: safeFiniteNumber(d.prWeightKg, 0, 0, 600, 2),
            prReps: safeFiniteNumber(d.prReps, 1, 1, 500, 0),
            prDateKey: normalizeDateKey(d.prDateKey, todayKey),
            recentSets: Array.isArray(d.recentSets) ? d.recentSets.slice(0, 30) : [],
          };
        }
        setExerciseStats(map);
      },
      (error) => {
        if (active) handleFirestoreError(error, OperationType.LIST, statsPath);
      }
    );

    const quickProductsPath = `users/${uid}/customQuickProducts`;
    const quickProductsQuery = query(
      collection(db, quickProductsPath),
      where('userId', '==', uid),
      limit(150)
    );
    const unsubQuickProducts = onSnapshot(
      quickProductsQuery,
      (snap) => {
        if (!active) return;
        const list: QuickMacroProduct[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          const rawCategory = String(d.category || 'protein') as QuickMacroCategory;
          return {
            id: docSnap.id,
            userId: String(d.userId || uid),
            name: String(d.name || 'Własny produkt'),
            category: VALID_QUICK_MACRO_CATEGORIES.has(rawCategory) ? rawCategory : 'protein',
            portionLabel: String(d.portionLabel || '100g'),
            baseGrams: Math.max(1, Math.min(2000, Math.round(Number(d.baseGrams) || 100))),
            calories: Math.max(0, Math.min(5000, Math.round(Number(d.calories) || 0))),
            protein: Math.max(0, Math.min(300, Math.round((Number(d.protein) || 0) * 10) / 10)),
            carbs: Math.max(0, Math.min(600, Math.round((Number(d.carbs) || 0) * 10) / 10)),
            fat: Math.max(0, Math.min(300, Math.round((Number(d.fat) || 0) * 10) / 10)),
            isCustom: true,
          };
        });
        setCustomQuickProducts(list);
      },
      (error) => {
        if (active) handleFirestoreError(error, OperationType.LIST, quickProductsPath);
      }
    );

    const favoriteMealsPath = `users/${uid}/favorite_meals`;
    const favoriteMealsQuery = query(
      collection(db, favoriteMealsPath),
      where('userId', '==', uid),
      limit(100)
    );
    const unsubFavoriteMeals = onSnapshot(
      favoriteMealsQuery,
      (snap) => {
        if (!active) return;
        const list: FavoriteMeal[] = snap.docs
          .map((docSnap) => {
            const d = docSnap.data();
            const base = {
              title: String(d.title || 'Ulubiony posiłek'),
              totalCalories: Number(d.totalCalories) || 0,
              totalProtein: Number(d.totalProtein) || 0,
              totalCarbs: Number(d.totalCarbs) || 0,
              totalFat: Number(d.totalFat) || 0,
            };
            return {
              id: docSnap.id,
              userId: String(d.userId || uid),
              sourceMealKey: String(d.sourceMealKey || buildFavoriteMealKey(base)),
              mealType: d.mealType || 'obiad',
              title: base.title,
              rawInput: String(d.rawInput || ''),
              source: d.source || 'manual',
              ingredients: Array.isArray(d.ingredients) ? d.ingredients : [],
              totalCalories: base.totalCalories,
              totalProtein: base.totalProtein,
              totalCarbs: base.totalCarbs,
              totalFat: base.totalFat,
              aiNotes: String(d.aiNotes || ''),
              createdAtMs: d.createdAt?.toMillis ? d.createdAt.toMillis() : Date.now(),
            } as FavoriteMeal;
          })
          .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
        setFavoriteMeals(list);
      },
      (error) => {
        if (active) handleFirestoreError(error, OperationType.LIST, favoriteMealsPath);
      }
    );

    const weightLogsPath = `users/${uid}/weightLogs`;
    const weightLogsQuery = query(
      collection(db, weightLogsPath),
      where('userId', '==', uid),
      limit(60)
    );
    const unsubWeightLogs = onSnapshot(
      weightLogsQuery,
      (snap) => {
        if (!active) return;
        const list: WeightLog[] = snap.docs
          .map((docSnap) => {
            const d = docSnap.data();
            return {
              id: docSnap.id,
              userId: String(d.userId || uid),
              dateKey: normalizeDateKey(d.dateKey || docSnap.id, todayKey),
              weightKg: clampWeightKg(Number(d.weightKg)),
            };
          })
          .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
        setWeightLogs(list);
      },
      (error) => {
        if (active) handleFirestoreError(error, OperationType.LIST, weightLogsPath);
      }
    );

    const exerciseNotesPath = `users/${uid}/exerciseNotes`;
    const exerciseNotesQuery = query(
      collection(db, exerciseNotesPath),
      where('userId', '==', uid),
      limit(150)
    );
    const unsubExerciseNotes = onSnapshot(
      exerciseNotesQuery,
      (snap) => {
        if (!active) return;
        const map: Record<string, string> = {};
        snap.docs.forEach((docSnap) => {
          const d = docSnap.data();
          const key = String(d.exerciseKey || docSnap.id);
          const cleaned = sanitizeTechnicalNote(d.note);
          if (key && cleaned) {
            map[key] = cleaned;
          }
        });
        setExerciseNotes(map);
      },
      (error) => {
        if (active) handleFirestoreError(error, OperationType.LIST, exerciseNotesPath);
      }
    );

    const calorieAdjPath = `users/${uid}/daily_calorie_adjustments`;
    const calorieAdjQuery = query(
      collection(db, calorieAdjPath),
      where('userId', '==', uid),
      limit(60)
    );
    const unsubCalorieAdjustments = onSnapshot(
      calorieAdjQuery,
      (snap) => {
        if (!active) return;
        const map: Record<string, DailyCalorieAdjustment> = {};
        snap.docs.forEach((docSnap) => {
          const normalized = normalizeDailyCalorieAdjustment(
            docSnap.data() as Partial<DailyCalorieAdjustment>,
            uid,
            docSnap.id
          );
          if (normalized) {
            map[normalized.dateKey] = normalized;
          }
        });
        setFirestoreCalorieAdjustments(map);
      },
      (error) => {
        if (active) handleFirestoreError(error, OperationType.LIST, calorieAdjPath);
      }
    );

    return () => {
      active = false;
      unsubProfile();
      unsubPlans();
      unsubMeals();
      unsubSleep();
      unsubAdapt();
      unsubSteps();
      unsubHydration();
      unsubDayType();
      unsubTodayDayType();
      unsubCustomExercises();
      unsubChat();
      unsubExerciseStats();
      unsubQuickProducts();
      unsubFavoriteMeals();
      unsubWeightLogs();
      unsubExerciseNotes();
      unsubCalorieAdjustments();
    };
  }, [authReady, firebaseUser, isDemoMode, todayKey, verificationTick]);

  // Active state resolved for either Demo Mode or Live Firestore
  const activeProfile = isDemoMode ? demoState.profile : profile;
  const activeWorkoutPlans = isDemoMode ? demoState.plans : workoutPlans;
  const activePlan = useMemo<WorkoutPlan | null>(() => {
    if (activeWorkoutPlans.length === 0) return null;
    const preferredId = activeProfile?.activePlanId || '';
    if (preferredId) {
      const matched = activeWorkoutPlans.find((p) => p.id === preferredId);
      if (matched) return matched;
    }
    return activeWorkoutPlans[0];
  }, [activeProfile?.activePlanId, activeWorkoutPlans]);
  const activePlanId = activePlan?.id || '';
  const activeMeals = isDemoMode ? demoState.meals : meals;
  const activeSleepLogs = isDemoMode ? demoState.sleepLogs : sleepLogs;
  const activeAdaptations = isDemoMode ? demoState.adaptations : adaptations;
  const activeDailyStepsByDate = isDemoMode ? demoState.dailySteps : firestoreDailySteps;
  const activeDailyDayTypesByDate = useMemo<Record<string, DailyDayType>>(() => {
    if (isDemoMode) return demoState.dailyDayTypes;
    if (!firestoreTodayDayType) return firestoreDailyDayTypes;
    return { ...firestoreDailyDayTypes, [todayKey]: firestoreTodayDayType };
  }, [demoState.dailyDayTypes, firestoreDailyDayTypes, firestoreTodayDayType, isDemoMode, todayKey]);
  const activeCalorieAdjustmentsByDate = isDemoMode
    ? demoState.dailyCalorieAdjustments
    : firestoreCalorieAdjustments;
  const todayCalorieAdjustment = activeCalorieAdjustmentsByDate[todayKey] || null;
  const todaySteps = clampSteps(activeDailyStepsByDate[todayKey] ?? 0);
  const todayHydration = useMemo<DailyHydration>(() => {
    const uid = isDemoMode ? demoState.profile.userId : firebaseUser?.uid || '';
    const raw = isDemoMode ? demoState.dailyHydration[todayKey] : firestoreTodayHydration;
    return normalizeDailyHydration(raw, uid, todayKey);
  }, [demoState.dailyHydration, demoState.profile.userId, firebaseUser?.uid, firestoreTodayHydration, isDemoMode, todayKey]);
  const todayDayType = useMemo<DailyDayType>(() => {
    const uid = isDemoMode ? demoState.profile.userId : firebaseUser?.uid || '';
    const raw = isDemoMode
      ? demoState.dailyDayTypes[todayKey]
      : firestoreTodayDayType ?? firestoreDailyDayTypes[todayKey];
    return normalizeDailyDayType(raw, uid, todayKey);
  }, [
    demoState.dailyDayTypes,
    demoState.profile.userId,
    firebaseUser?.uid,
    firestoreDailyDayTypes,
    firestoreTodayDayType,
    isDemoMode,
    todayKey,
  ]);
  const activeCustomExercises = isDemoMode ? demoState.customExercises : customExercises;
  const activeCustomQuickProducts = isDemoMode ? demoState.customQuickProducts : customQuickProducts;
  const activeFavoriteMeals = isDemoMode ? demoState.favoriteMeals : favoriteMeals;
  const activeChatMessages = isDemoMode ? demoState.chatMessages : chatMessages;
  const activeExerciseStats = isDemoMode ? demoState.exerciseStats : exerciseStats;
  const activeWeightLogs = isDemoMode ? demoState.weightLogs : weightLogs;
  const activeExerciseNotes = isDemoMode ? demoState.exerciseNotes : exerciseNotes;
  const activeTrainingCalendar = isDemoMode
    ? demoState.trainingCalendar
    : firestoreTrainingCalendar;

  const yesterdayKey = useMemo(() => getYesterdayDateKey(todayKey), [todayKey]);

  const todayMeals = useMemo(
    () => activeMeals.filter((m) => m.dateKey === todayKey),
    [activeMeals, todayKey]
  );
  const yesterdayMeals = useMemo(
    () => activeMeals.filter((m) => m.dateKey === yesterdayKey),
    [activeMeals, yesterdayKey]
  );
  const latestSleep = activeSleepLogs[0] || null;
  const todayAdaptation = activeAdaptations[todayKey] || null;

  // Auth Actions
  const loginWithEmail = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
    setIsDemoMode(false);
  }, []);

  const registerWithEmail = useCallback(async (email: string, password: string, displayName: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    const cleanName = displayName.trim().slice(0, 80) || email.split('@')[0] || 'Sportowiec';
    await updateProfile(cred.user, { displayName: cleanName });
    await sendEmailVerification(cred.user);
    setIsDemoMode(false);
  }, []);

  const loginWithGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
    setIsDemoMode(false);
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  }, []);

  const refreshVerificationStatus = useCallback(async () => {
    if (auth.currentUser) {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      setFirebaseUser(auth.currentUser);
      setVerificationTick((tick) => tick + 1);
    }
  }, []);

  const logout = useCallback(async () => {
    if (isDemoMode) {
      setIsDemoMode(false);
      return;
    }
    await signOut(auth);
    bootstrapPromiseRef.current = null;
    pendingAutopilotWriteRef.current = null;
    pendingDayTypeWriteRef.current = null;
    setProfile(null);
    setWorkoutPlans([]);
    setWorkoutPlansLoaded(false);
    setMeals([]);
    setSleepLogs([]);
    setAdaptations({});
    setFirestoreDailySteps({});
    setFirestoreTodayHydration(null);
    setFirestoreDailyDayTypes({});
    setFirestoreTodayDayType(null);
    setHasExplicitTodayDayType(false);
    setFirestoreTrainingCalendar(createDefaultTrainingCalendarState());
    setFirestoreCalorieAdjustments({});
    setCustomExercises([]);
    setCustomQuickProducts([]);
    setFavoriteMeals([]);
    setChatMessages([]);
    setExerciseStats({});
    setWeightLogs([]);
    setExerciseNotes({});
  }, [isDemoMode]);

  const enterDemoMode = useCallback(() => {
    setIsDemoMode(true);
  }, []);

  // Ensures parent users/{uid} document exists before subcollection writes (required by Firestore security rules)
  const ensureUserProfileDoc = useCallback(async (): Promise<void> => {
    if (!firebaseUser) return;
    if (bootstrapPromiseRef.current) {
      await bootstrapPromiseRef.current;
    }
    const uid = firebaseUser.uid;
    const userDocRef = doc(db, 'users', uid);
    const snap = await getDoc(userDocRef);
    if (!snap.exists()) {
      const safeEmail =
        firebaseUser.email && firebaseUser.email.trim().length >= 3
          ? firebaseUser.email.trim()
          : profile?.email && profile.email.trim().length >= 3
            ? profile.email.trim()
            : 'user@formaai.pl';
      const safeDisplayName =
        String(
          profile?.displayName ||
            firebaseUser.displayName ||
            safeEmail.split('@')[0] ||
            'Sportowiec'
        )
          .trim()
          .slice(0, 80) || 'Sportowiec';
      const baseDefaults = createDefaultProfile(uid, safeDisplayName, safeEmail);
      await setDoc(
        userDocRef,
        stripUndefinedDeep({
          ...baseDefaults,
          userId: uid,
          displayName: safeDisplayName,
          email: safeEmail,
          activePlanId: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
        { merge: true }
      );
    }
  }, [firebaseUser, profile?.displayName, profile?.email]);

  // Safely upserts fields on users/{uid} using setDoc(..., { merge: true }) and creates the full profile if missing
  const upsertUserProfileFields = useCallback(
    async (
      patch: Record<string, unknown>,
      previousProfile?: UserProfile | null
    ): Promise<void> => {
      if (!firebaseUser) return;
      if (bootstrapPromiseRef.current) {
        await bootstrapPromiseRef.current;
      }
      const uid = firebaseUser.uid;
      const userDocRef = doc(db, 'users', uid);
      const existingSnap = await getDoc(userDocRef);
      if (existingSnap.exists()) {
        const cleanPatch = stripUndefinedDeep({
          ...patch,
          updatedAt: serverTimestamp(),
        });
        await setDoc(userDocRef, cleanPatch, { merge: true });
      } else {
        const fallbackProf = previousProfile ?? profile;
        const safeEmail =
          firebaseUser.email && firebaseUser.email.trim().length >= 3
            ? firebaseUser.email.trim()
            : fallbackProf?.email && fallbackProf.email.trim().length >= 3
              ? fallbackProf.email.trim()
              : 'user@formaai.pl';
        const safeDisplayName =
          String(
            fallbackProf?.displayName ||
              firebaseUser.displayName ||
              safeEmail.split('@')[0] ||
              'Sportowiec'
          )
            .trim()
            .slice(0, 80) || 'Sportowiec';
        const baseDefaults = createDefaultProfile(uid, safeDisplayName, safeEmail);
        await setDoc(
          userDocRef,
          stripUndefinedDeep({
            ...baseDefaults,
            ...patch,
            userId: uid,
            displayName:
              typeof patch.displayName === 'string' && patch.displayName.trim()
                ? patch.displayName.trim().slice(0, 80)
                : safeDisplayName,
            email: safeEmail,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
          { merge: true }
        );
      }
    },
    [firebaseUser, profile]
  );

  // Data Mutations
  const updateProfileGoals = useCallback(
    async (
      updates: Partial<
        Pick<
          UserProfile,
          | 'displayName'
          | 'dailyCaloriesGoal'
          | 'proteinGoal'
          | 'carbsGoal'
          | 'fatGoal'
          | 'trainingMacros'
          | 'restMacros'
          | 'sleepHoursGoal'
          | 'restDayCalorieAdjustment'
          | 'gender'
          | 'age'
          | 'heightCm'
          | 'weightKg'
          | 'activityLevel'
          | 'primaryGoal'
          | 'dailyStepsGoal'
          | 'includeStepsInCalorieBudget'
          | 'neonTheme'
        >
      >
    ) => {
      const gender: UserGender =
        (updates.gender ?? activeProfile?.gender) === 'kobieta' ? 'kobieta' : 'mezczyzna';
      const rawActivity = updates.activityLevel ?? activeProfile?.activityLevel ?? 'srednia';
      const activityLevel: ActivityLevel = VALID_ACTIVITY_LEVELS.has(rawActivity)
        ? rawActivity
        : 'srednia';
      const rawGoal = updates.primaryGoal ?? activeProfile?.primaryGoal ?? 'utrzymanie';
      const primaryGoal: PrimaryGoal = VALID_PRIMARY_GOALS.has(rawGoal)
        ? rawGoal
        : 'utrzymanie';

      const currentDual = resolveProfileDualMacros(activeProfile);

      let nextTrainingMacros = updates.trainingMacros
        ? sanitizeMacroTargets(updates.trainingMacros, currentDual.trainingMacros)
        : sanitizeMacroTargets(
            {
              calories: updates.dailyCaloriesGoal ?? currentDual.trainingMacros.calories,
              protein: updates.proteinGoal ?? currentDual.trainingMacros.protein,
              carbs: updates.carbsGoal ?? currentDual.trainingMacros.carbs,
              fat: updates.fatGoal ?? currentDual.trainingMacros.fat,
            },
            currentDual.trainingMacros
          );

      let nextRestMacros = currentDual.restMacros;
      if (updates.restMacros) {
        nextRestMacros = sanitizeMacroTargets(updates.restMacros, currentDual.restMacros);
      } else if (updates.restDayCalorieAdjustment !== undefined) {
        nextRestMacros = deriveDefaultRestMacros(
          nextTrainingMacros,
          updates.restDayCalorieAdjustment
        );
      } else if (
        updates.dailyCaloriesGoal !== undefined &&
        updates.trainingMacros === undefined
      ) {
        // When an external adjustment updates dailyCaloriesGoal (e.g. weekly AI report),
        // preserve the user's Training vs Rest calorie delta and shift Rest Day carbs smoothly.
        const deltaKcal = nextTrainingMacros.calories - currentDual.trainingMacros.calories;
        const shiftedRestCalories = Math.max(
          800,
          Math.min(10000, currentDual.restMacros.calories + deltaKcal)
        );
        const shiftedRestCarbs = Math.max(
          0,
          Math.min(1200, Math.round(currentDual.restMacros.carbs + deltaKcal / 4))
        );
        nextRestMacros = sanitizeMacroTargets(
          {
            ...currentDual.restMacros,
            calories: shiftedRestCalories,
            carbs: shiftedRestCarbs,
          },
          currentDual.restMacros
        );
      }

      const nextAge = safeFiniteNumber(updates.age ?? activeProfile?.age, 28, 14, 100, 0);
      const nextHeightCm = safeFiniteNumber(updates.heightCm ?? activeProfile?.heightCm, 180, 120, 240, 0);
      const nextWeightKg = safeFiniteNumber(updates.weightKg ?? activeProfile?.weightKg, 80, 35, 250, 1);
      const nextDailyStepsGoal = safeFiniteNumber(
        updates.dailyStepsGoal ?? activeProfile?.dailyStepsGoal,
        10000,
        1000,
        50000,
        0
      );

      // Detect whether user manually edited macros vs changed physical/goal parameters
      const macroEqual = (a: MacroTargets, b: MacroTargets) =>
        a.calories === b.calories && a.protein === b.protein && a.carbs === b.carbs && a.fat === b.fat;
      const userManuallyChangedMacros =
        !macroEqual(nextTrainingMacros, currentDual.trainingMacros) ||
        !macroEqual(nextRestMacros, currentDual.restMacros);
      const physicalOrGoalChanged =
        Boolean(activeProfile) &&
        (gender !== activeProfile?.gender ||
          nextAge !== activeProfile?.age ||
          nextHeightCm !== activeProfile?.heightCm ||
          nextWeightKg !== activeProfile?.weightKg ||
          activityLevel !== activeProfile?.activityLevel ||
          primaryGoal !== activeProfile?.primaryGoal);

      let nextAutopilotState: AutopilotState | undefined = activeProfile?.autopilotState;
      if (activeProfile?.autopilotEnabled && physicalOrGoalChanged && !userManuallyChangedMacros) {
        const plan = calculateScienceBackedMacros({
          profile: {
            gender,
            age: nextAge,
            heightCm: nextHeightCm,
            weightKg: nextWeightKg,
            activityLevel,
            primaryGoal,
            dailyStepsGoal: nextDailyStepsGoal,
          },
          dailyStepsByDate: activeDailyStepsByDate,
          weightLogs: activeWeightLogs,
          todayKey,
        });
        nextTrainingMacros = plan.trainingMacros;
        nextRestMacros = plan.restMacros;
        nextAutopilotState = buildAutopilotState({
          todayKey,
          trigger: 'goal',
          notePl: `Autopilot: przeliczono makro po zmianie parametrów profilu (BMR ${plan.bmrKcal} kcal, średnio ${plan.avgSteps7d.toLocaleString('pl-PL')} kroków/d).`,
          plan,
        });
      }

      const restDayCalorieAdjustment = clampRestDayCalorieAdjustment(
        nextRestMacros.calories - nextTrainingMacros.calories
      );

      const sanitized = {
        displayName:
          String(updates.displayName ?? activeProfile?.displayName ?? 'Sportowiec').trim().slice(0, 80) ||
          'Sportowiec',
        dailyCaloriesGoal: nextTrainingMacros.calories,
        proteinGoal: nextTrainingMacros.protein,
        carbsGoal: nextTrainingMacros.carbs,
        fatGoal: nextTrainingMacros.fat,
        trainingMacros: nextTrainingMacros,
        restMacros: nextRestMacros,
        sleepHoursGoal: safeFiniteNumber(
          updates.sleepHoursGoal ?? activeProfile?.sleepHoursGoal,
          8,
          4,
          14,
          1
        ),
        restDayCalorieAdjustment,
        gender,
        age: nextAge,
        heightCm: nextHeightCm,
        weightKg: nextWeightKg,
        activityLevel,
        primaryGoal,
        dailyStepsGoal: nextDailyStepsGoal,
        includeStepsInCalorieBudget: Boolean(
          updates.includeStepsInCalorieBudget ?? activeProfile?.includeStepsInCalorieBudget ?? false
        ),
        neonTheme: normalizeNeonTheme(updates.neonTheme ?? activeProfile?.neonTheme ?? getStoredNeonTheme()),
        ...(nextAutopilotState ? { autopilotState: nextAutopilotState } : {}),
      };

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          profile: { ...prev.profile, ...sanitized },
        }));
        return;
      }

      if (!firebaseUser) return;
      const path = `users/${firebaseUser.uid}`;
      try {
        await upsertUserProfileFields(sanitized);
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [
      activeDailyStepsByDate,
      activeProfile,
      activeWeightLogs,
      firebaseUser,
      isDemoMode,
      todayKey,
      upsertUserProfileFields,
    ]
  );

  const toggleIncludeStepsInBudget = useCallback(
    async (enabled: boolean) => {
      const nextValue = Boolean(enabled);
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          profile: { ...prev.profile, includeStepsInCalorieBudget: nextValue },
        }));
        return;
      }

      if (!firebaseUser) return;
      const previousProfile = profile;
      setProfile((prev) => (prev ? { ...prev, includeStepsInCalorieBudget: nextValue } : prev));
      const path = `users/${firebaseUser.uid}`;
      try {
        await upsertUserProfileFields({ includeStepsInCalorieBudget: nextValue }, previousProfile);
      } catch (error) {
        if (previousProfile) setProfile(previousProfile);
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [firebaseUser, isDemoMode, profile, upsertUserProfileFields]
  );

  const updateNeonTheme = useCallback(
    async (theme: NeonThemeId) => {
      const cleanTheme = normalizeNeonTheme(theme);
      saveStoredNeonTheme(cleanTheme);
      applyNeonThemeToDom(cleanTheme);

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          profile: { ...prev.profile, neonTheme: cleanTheme },
        }));
        return;
      }

      const previousProfile = profile;
      setProfile((prev) => (prev ? { ...prev, neonTheme: cleanTheme } : prev));

      if (!firebaseUser) return;
      const path = `users/${firebaseUser.uid}`;
      try {
        await upsertUserProfileFields({ neonTheme: cleanTheme }, previousProfile);
      } catch (error) {
        if (previousProfile) setProfile(previousProfile);
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [firebaseUser, isDemoMode, profile, upsertUserProfileFields]
  );

  const activateDeloadMode = useCallback(
    async (durationDays = 7, reductionPct = 28) => {
      const nextDeload = createDeloadModeState(todayKey, durationDays, reductionPct);

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          profile: { ...prev.profile, deloadMode: nextDeload },
        }));
        return;
      }

      const previousProfile = profile;
      setProfile((prev) => (prev ? { ...prev, deloadMode: nextDeload } : prev));

      if (!firebaseUser) return;
      const path = `users/${firebaseUser.uid}`;
      try {
        await upsertUserProfileFields({ deloadMode: nextDeload }, previousProfile);
      } catch (error) {
        if (previousProfile) setProfile(previousProfile);
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [firebaseUser, isDemoMode, profile, todayKey, upsertUserProfileFields]
  );

  const deactivateDeloadMode = useCallback(async () => {
    const nextDeload = createInactiveDeloadModeState(
      isDemoMode ? demoState.profile.deloadMode : profile?.deloadMode,
      todayKey
    );

    if (isDemoMode) {
      setDemoState((prev) => ({
        ...prev,
        profile: { ...prev.profile, deloadMode: nextDeload },
      }));
      return;
    }

    const previousProfile = profile;
    setProfile((prev) => (prev ? { ...prev, deloadMode: nextDeload } : prev));

    if (!firebaseUser) return;
    const path = `users/${firebaseUser.uid}`;
    try {
      await upsertUserProfileFields({ deloadMode: nextDeload }, previousProfile);
    } catch (error) {
      if (previousProfile) setProfile(previousProfile);
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }, [
    demoState.profile.deloadMode,
    firebaseUser,
    isDemoMode,
    profile,
    todayKey,
    upsertUserProfileFields,
  ]);

  const persistAutopilotProfilePatch = useCallback(
    async (
      patch: Partial<UserProfile> & { autopilotEnabled: boolean },
      previousProfile: UserProfile | null
    ) => {
      if (!firebaseUser) return;
      const uid = firebaseUser.uid;
      const path = `users/${uid}`;

      pendingAutopilotWriteRef.current = {
        expectedEnabled: patch.autopilotEnabled,
        optimisticPatch: patch,
        expiresAtMs: Date.now() + 15_000,
      };

      try {
        await upsertUserProfileFields(patch, previousProfile);
      } catch (error) {
        pendingAutopilotWriteRef.current = null;
        if (previousProfile) {
          setProfile(previousProfile);
        }
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [firebaseUser, upsertUserProfileFields]
  );

  const applyAutopilotSyncResult = useCallback(
    async (params: {
      trainingMacros: MacroTargets;
      restMacros: MacroTargets;
      autopilotState: AutopilotState;
      enableAutopilot?: boolean;
    }) => {
      const cleanTraining = sanitizeMacroTargets(params.trainingMacros);
      const cleanRest = sanitizeMacroTargets(params.restMacros);
      const restDayCalorieAdjustment = clampRestDayCalorieAdjustment(
        cleanRest.calories - cleanTraining.calories
      );
      const nextEnabled =
        params.enableAutopilot !== undefined
          ? Boolean(params.enableAutopilot)
          : Boolean(activeProfile?.autopilotEnabled ?? true);

      const payload = {
        autopilotEnabled: nextEnabled,
        autopilotState: params.autopilotState,
        dailyCaloriesGoal: cleanTraining.calories,
        proteinGoal: cleanTraining.protein,
        carbsGoal: cleanTraining.carbs,
        fatGoal: cleanTraining.fat,
        trainingMacros: cleanTraining,
        restMacros: cleanRest,
        restDayCalorieAdjustment,
      };

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          profile: {
            ...prev.profile,
            ...payload,
          },
        }));
        return;
      }

      const previousProfile = profile;
      setProfile((prev) => (prev ? { ...prev, ...payload } : prev));
      await persistAutopilotProfilePatch(payload, previousProfile);
    },
    [activeProfile?.autopilotEnabled, isDemoMode, persistAutopilotProfilePatch, profile]
  );

  const toggleAutopilotMode = useCallback(
    async (enabled: boolean) => {
      const nextEnabled = Boolean(enabled);
      if (!nextEnabled) {
        if (isDemoMode) {
          setDemoState((prev) => ({
            ...prev,
            profile: { ...prev.profile, autopilotEnabled: false },
          }));
          return;
        }
        const previousProfile = profile;
        setProfile((prev) => (prev ? { ...prev, autopilotEnabled: false } : prev));
        await persistAutopilotProfilePatch({ autopilotEnabled: false }, previousProfile);
        return;
      }

      const safeProfileForCalc =
        activeProfile ??
        createDefaultProfile(
          firebaseUser?.uid || 'local',
          firebaseUser?.displayName || 'Sportowiec',
          firebaseUser?.email || 'user@formaai.pl'
        );

      const plan = calculateScienceBackedMacros({
        profile: safeProfileForCalc,
        dailyStepsByDate: activeDailyStepsByDate,
        weightLogs: activeWeightLogs,
        todayKey,
      });
      const autopilotState = buildAutopilotState({
        todayKey,
        trigger: 'toggle',
        notePl: `Autopilot włączony: wyliczono cele (Mifflin-St Jeor, średnio ${plan.avgSteps7d.toLocaleString('pl-PL')} kroków/d, białko ${plan.proteinPerKg.toFixed(1).replace('.', ',')} g/kg ISSN).`,
        plan,
      });
      await applyAutopilotSyncResult({
        trainingMacros: plan.trainingMacros,
        restMacros: plan.restMacros,
        autopilotState,
        enableAutopilot: true,
      });
    },
    [
      activeDailyStepsByDate,
      activeProfile,
      activeWeightLogs,
      applyAutopilotSyncResult,
      firebaseUser?.displayName,
      firebaseUser?.email,
      firebaseUser?.uid,
      isDemoMode,
      persistAutopilotProfilePatch,
      profile,
      todayKey,
    ]
  );

  const setTodaySteps = useCallback(
    async (nextSteps: number) => {
      const safeSteps = clampSteps(nextSteps);

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          dailySteps: {
            ...prev.dailySteps,
            [todayKey]: safeSteps,
          },
        }));
        return;
      }

      if (!firebaseUser) return;
      const safeTodayKey = normalizeDateKey(todayKey, getTodayDateKey());
      const docRef = doc(db, 'users', firebaseUser.uid, 'dailySteps', safeTodayKey);
      const path = `users/${firebaseUser.uid}/dailySteps/${safeTodayKey}`;
      try {
        await ensureUserProfileDoc();
        const existing = await getDoc(docRef);
        if (existing.exists()) {
          await setDoc(
            docRef,
            stripUndefinedDeep({
              steps: safeSteps,
              updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        } else {
          await setDoc(
            docRef,
            stripUndefinedDeep({
              userId: firebaseUser.uid,
              dateKey: safeTodayKey,
              steps: safeSteps,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [ensureUserProfileDoc, firebaseUser, isDemoMode, todayKey]
  );

  const addTodaySteps = useCallback(
    async (delta: number) => {
      const safeDelta = Number.isFinite(delta) ? Math.round(delta) : 0;
      await setTodaySteps(todaySteps + safeDelta);
    },
    [setTodaySteps, todaySteps]
  );

  const addTodayWater = useCallback(
    async (deltaMl: number) => {
      const safeDelta = Number.isFinite(deltaMl) ? Math.round(deltaMl) : 0;
      const nextWaterMl = clampWaterMl(todayHydration.waterMl + safeDelta);

      if (isDemoMode) {
        setDemoState((prev) => {
          const current = normalizeDailyHydration(
            prev.dailyHydration[todayKey],
            prev.profile.userId,
            todayKey
          );
          return {
            ...prev,
            dailyHydration: {
              ...prev.dailyHydration,
              [todayKey]: {
                ...current,
                waterMl: clampWaterMl(current.waterMl + safeDelta),
              },
            },
          };
        });
        return;
      }

      if (!firebaseUser) return;
      const uid = firebaseUser.uid;
      const safeTodayKey = normalizeDateKey(todayKey, getTodayDateKey());
      const docRef = doc(db, 'users', uid, 'dailyHydration', safeTodayKey);
      const path = `users/${uid}/dailyHydration/${safeTodayKey}`;
      try {
        await ensureUserProfileDoc();
        const existing = await getDoc(docRef);
        if (existing.exists()) {
          await setDoc(
            docRef,
            stripUndefinedDeep({
              waterMl: nextWaterMl,
              updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        } else {
          const base = createDefaultDailyHydration(uid, safeTodayKey);
          await setDoc(
            docRef,
            stripUndefinedDeep({
              userId: base.userId,
              dateKey: safeTodayKey,
              waterMl: nextWaterMl,
              waterGoalMl: base.waterGoalMl,
              caffeineLogs: base.caffeineLogs,
              creatineTaken: base.creatineTaken,
              citrullineTaken: base.citrullineTaken,
              wpcTaken: base.wpcTaken,
              wpcMealId: base.wpcMealId,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [ensureUserProfileDoc, firebaseUser, isDemoMode, todayHydration.waterMl, todayKey]
  );

  const addTodayCaffeine = useCallback(
    async (mg: number) => {
      const entry = createCaffeineLogEntry(mg, new Date());

      if (isDemoMode) {
        setDemoState((prev) => {
          const current = normalizeDailyHydration(
            prev.dailyHydration[todayKey],
            prev.profile.userId,
            todayKey
          );
          const nextLogs = [...current.caffeineLogs, entry].slice(-MAX_CAFFEINE_LOGS_PER_DAY);
          return {
            ...prev,
            dailyHydration: {
              ...prev.dailyHydration,
              [todayKey]: {
                ...current,
                caffeineLogs: nextLogs,
              },
            },
          };
        });
        return;
      }

      if (!firebaseUser) return;
      const uid = firebaseUser.uid;
      const safeTodayKey = normalizeDateKey(todayKey, getTodayDateKey());
      const docRef = doc(db, 'users', uid, 'dailyHydration', safeTodayKey);
      const path = `users/${uid}/dailyHydration/${safeTodayKey}`;
      const nextLogs = [...todayHydration.caffeineLogs, entry].slice(-MAX_CAFFEINE_LOGS_PER_DAY);

      try {
        await ensureUserProfileDoc();
        const existing = await getDoc(docRef);
        if (existing.exists()) {
          await setDoc(
            docRef,
            stripUndefinedDeep({
              caffeineLogs: nextLogs,
              updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        } else {
          const base = createDefaultDailyHydration(uid, safeTodayKey);
          await setDoc(
            docRef,
            stripUndefinedDeep({
              userId: base.userId,
              dateKey: safeTodayKey,
              waterMl: base.waterMl,
              waterGoalMl: base.waterGoalMl,
              caffeineLogs: nextLogs,
              creatineTaken: base.creatineTaken,
              citrullineTaken: base.citrullineTaken,
              wpcTaken: base.wpcTaken,
              wpcMealId: base.wpcMealId,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [ensureUserProfileDoc, firebaseUser, isDemoMode, todayHydration.caffeineLogs, todayKey]
  );

  const toggleTodaySupplement = useCallback(
    async (supplement: SupplementKey) => {
      if (isDemoMode) {
        setDemoState((prev) => {
          const uid = prev.profile.userId;
          const current = normalizeDailyHydration(prev.dailyHydration[todayKey], uid, todayKey);
          let nextHydration = { ...current };
          let nextMeals = prev.meals;

          if (supplement === 'creatine') {
            nextHydration.creatineTaken = !current.creatineTaken;
          } else if (supplement === 'citrulline') {
            nextHydration.citrullineTaken = !current.citrullineTaken;
          } else if (supplement === 'wpc') {
            const turningOn = !current.wpcTaken;
            if (turningOn) {
              const mealId = makeSafeId('wpc');
              const wpcMealInput = createWpcMealInput(todayKey);
              const newMeal: MealEntry = {
                ...wpcMealInput,
                id: mealId,
                userId: uid,
                createdAtMs: Date.now(),
              };
              nextMeals = [newMeal, ...prev.meals];
              nextHydration.wpcTaken = true;
              nextHydration.wpcMealId = mealId;
            } else {
              if (current.wpcMealId) {
                nextMeals = prev.meals.filter((m) => m.id !== current.wpcMealId);
              }
              nextHydration.wpcTaken = false;
              nextHydration.wpcMealId = '';
            }
          }

          return {
            ...prev,
            meals: nextMeals,
            dailyHydration: {
              ...prev.dailyHydration,
              [todayKey]: nextHydration,
            },
          };
        });
        return;
      }

      if (!firebaseUser) return;
      const uid = firebaseUser.uid;
      const safeTodayKey = normalizeDateKey(todayKey, getTodayDateKey());
      const docRef = doc(db, 'users', uid, 'dailyHydration', safeTodayKey);
      const path = `users/${uid}/dailyHydration/${safeTodayKey}`;

      try {
        await ensureUserProfileDoc();
        const existing = await getDoc(docRef);
        const current = existing.exists()
          ? normalizeDailyHydration(existing.data() as Partial<DailyHydration>, uid, safeTodayKey)
          : createDefaultDailyHydration(uid, safeTodayKey);

        let nextCreatine = current.creatineTaken;
        let nextCitrulline = current.citrullineTaken;
        let nextWpc = current.wpcTaken;
        let nextWpcMealId = current.wpcMealId;

        const batch = writeBatch(db);

        if (supplement === 'creatine') {
          nextCreatine = !current.creatineTaken;
        } else if (supplement === 'citrulline') {
          nextCitrulline = !current.citrullineTaken;
        } else if (supplement === 'wpc') {
          const turningOn = !current.wpcTaken;
          if (turningOn) {
            const mealId = makeSafeId('wpc');
            const wpcMeal = createWpcMealInput(safeTodayKey);
            const mealDocRef = doc(db, 'users', uid, 'meals', mealId);
            batch.set(
              mealDocRef,
              stripUndefinedDeep({
                userId: uid,
                dateKey: safeTodayKey,
                mealType: wpcMeal.mealType,
                title: wpcMeal.title,
                rawInput: wpcMeal.rawInput,
                source: wpcMeal.source,
                ingredients: wpcMeal.ingredients,
                totalCalories: wpcMeal.totalCalories,
                totalProtein: wpcMeal.totalProtein,
                totalCarbs: wpcMeal.totalCarbs,
                totalFat: wpcMeal.totalFat,
                aiNotes: wpcMeal.aiNotes,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              }),
              { merge: true }
            );
            nextWpc = true;
            nextWpcMealId = mealId;
          } else {
            if (current.wpcMealId) {
              const mealDocRef = doc(db, 'users', uid, 'meals', current.wpcMealId);
              const existingMeal = await getDoc(mealDocRef);
              if (existingMeal.exists()) {
                batch.delete(mealDocRef);
              }
            }
            nextWpc = false;
            nextWpcMealId = '';
          }
        }

        if (existing.exists()) {
          batch.set(
            docRef,
            stripUndefinedDeep({
              creatineTaken: nextCreatine,
              citrullineTaken: nextCitrulline,
              wpcTaken: nextWpc,
              wpcMealId: nextWpcMealId,
              updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        } else {
          batch.set(
            docRef,
            stripUndefinedDeep({
              userId: uid,
              dateKey: safeTodayKey,
              waterMl: current.waterMl,
              waterGoalMl: current.waterGoalMl,
              caffeineLogs: current.caffeineLogs,
              creatineTaken: nextCreatine,
              citrullineTaken: nextCitrulline,
              wpcTaken: nextWpc,
              wpcMealId: nextWpcMealId,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        }

        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [ensureUserProfileDoc, firebaseUser, isDemoMode, todayKey]
  );

  const setActiveDayIndex = useCallback(
    async (index: number) => {
      const safeIndex = safeFiniteNumber(index, 0, 0, 13, 0);
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          profile: {
            ...prev.profile,
            activeDayIndex: safeIndex,
            nextWorkoutIndex: safeIndex,
          },
        }));
        return;
      }
      if (!firebaseUser) return;
      const path = `users/${firebaseUser.uid}`;
      try {
        await upsertUserProfileFields({
          activeDayIndex: safeIndex,
          nextWorkoutIndex: safeIndex,
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [firebaseUser, isDemoMode, upsertUserProfileFields]
  );

  const setTodayDayType = useCallback(
    async (nextDayType: DayType) => {
      const safeDayType = normalizeDayType(nextDayType);
      const safeTodayKey = normalizeDateKey(todayKey, getTodayDateKey());

      if (isDemoMode) {
        setDemoState((prev) => {
          const current = normalizeDailyDayType(
            prev.dailyDayTypes[safeTodayKey],
            prev.profile.userId,
            safeTodayKey
          );
          return {
            ...prev,
            dailyDayTypes: {
              ...prev.dailyDayTypes,
              [safeTodayKey]: {
                ...current,
                dayType: safeDayType,
              },
            },
          };
        });
        return;
      }

      if (!firebaseUser) return;
      const uid = firebaseUser.uid;
      const docRef = doc(db, 'users', uid, 'dailyDayTypes', safeTodayKey);
      const path = `users/${uid}/dailyDayTypes/${safeTodayKey}`;

      const previousTodayDayType = firestoreTodayDayType;
      const optimisticEntry: DailyDayType = {
        ...normalizeDailyDayType(
          firestoreTodayDayType ?? firestoreDailyDayTypes[safeTodayKey],
          uid,
          safeTodayKey
        ),
        dayType: safeDayType,
      };

      pendingDayTypeWriteRef.current = {
        dateKey: safeTodayKey,
        expectedDayType: safeDayType,
        expiresAtMs: Date.now() + 15_000,
      };
      setFirestoreTodayDayType(optimisticEntry);
      setFirestoreDailyDayTypes((prev) => ({
        ...prev,
        [safeTodayKey]: optimisticEntry,
      }));

      try {
        await ensureUserProfileDoc();
        const existing = await getDoc(docRef);
        if (existing.exists()) {
          await setDoc(
            docRef,
            stripUndefinedDeep({
              dayType: safeDayType,
              updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        } else {
          const base = createDefaultDailyDayType(uid, safeTodayKey);
          await setDoc(
            docRef,
            stripUndefinedDeep({
              userId: base.userId,
              dateKey: safeTodayKey,
              dayType: safeDayType,
              workoutCompleted: base.workoutCompleted,
              completedVariantName: base.completedVariantName,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        }
      } catch (error) {
        pendingDayTypeWriteRef.current = null;
        setFirestoreTodayDayType(previousTodayDayType);
        if (previousTodayDayType) {
          setFirestoreDailyDayTypes((prev) => ({
            ...prev,
            [safeTodayKey]: previousTodayDayType,
          }));
        }
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [
      ensureUserProfileDoc,
      firebaseUser,
      firestoreDailyDayTypes,
      firestoreTodayDayType,
      isDemoMode,
      todayKey,
    ]
  );

  const completeWorkoutAndAdvanceQueue = useCallback(
    async (
      totalDays: number,
      completedVariantName: string
    ): Promise<{ advanced: boolean; nextIndex: number }> => {
      const safeTotal = safeFiniteNumber(totalDays, 1, 1, 14, 0);
      const currentIdx = normalizeWorkoutIndex(
        activeProfile?.nextWorkoutIndex ?? activeProfile?.activeDayIndex ?? 0,
        safeTotal
      );

      if (todayDayType.dayType === 'rest') {
        return { advanced: false, nextIndex: currentIdx };
      }

      const nextIndex = getNextWorkoutIndex(currentIdx, safeTotal);
      const cleanName = String(completedVariantName || '').trim().slice(0, 100);
      const safeTodayKey = normalizeDateKey(todayKey, getTodayDateKey());

      if (isDemoMode) {
        setDemoState((prev) => {
          const currentDayState = normalizeDailyDayType(
            prev.dailyDayTypes[safeTodayKey],
            prev.profile.userId,
            safeTodayKey
          );
          return {
            ...prev,
            profile: {
              ...prev.profile,
              activeDayIndex: nextIndex,
              nextWorkoutIndex: nextIndex,
            },
            dailyDayTypes: {
              ...prev.dailyDayTypes,
              [safeTodayKey]: {
                ...currentDayState,
                dayType: 'training',
                workoutCompleted: true,
                completedVariantName: cleanName,
              },
            },
          };
        });
        return { advanced: true, nextIndex };
      }

      if (!firebaseUser) {
        return { advanced: false, nextIndex: currentIdx };
      }

      const uid = firebaseUser.uid;
      const userDocRef = doc(db, 'users', uid);
      const dayTypeDocRef = doc(db, 'users', uid, 'dailyDayTypes', safeTodayKey);
      const path = `users/${uid}/dailyDayTypes/${safeTodayKey}`;

      try {
        await ensureUserProfileDoc();
        const existingDayType = await getDoc(dayTypeDocRef);
        const batch = writeBatch(db);

        batch.set(
          userDocRef,
          stripUndefinedDeep({
            activeDayIndex: nextIndex,
            nextWorkoutIndex: nextIndex,
            updatedAt: serverTimestamp(),
          }),
          { merge: true }
        );

        if (existingDayType.exists()) {
          batch.set(
            dayTypeDocRef,
            stripUndefinedDeep({
              dayType: 'training',
              workoutCompleted: true,
              completedVariantName: cleanName,
              updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        } else {
          batch.set(
            dayTypeDocRef,
            stripUndefinedDeep({
              userId: uid,
              dateKey: safeTodayKey,
              dayType: 'training',
              workoutCompleted: true,
              completedVariantName: cleanName,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        }

        await batch.commit();
        return { advanced: true, nextIndex };
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
        return { advanced: false, nextIndex: currentIdx };
      }
    },
    [
      activeProfile?.activeDayIndex,
      activeProfile?.nextWorkoutIndex,
      ensureUserProfileDoc,
      firebaseUser,
      isDemoMode,
      todayDayType.dayType,
      todayKey,
    ]
  );

  const addMeal = useCallback(
    async (
      mealInput: Omit<MealEntry, 'id' | 'userId' | 'createdAtMs'>
    ): Promise<MealEntry | null> => {
      const mealId = makeSafeId('meal');
      const uid = isDemoMode ? demoState.profile.userId : firebaseUser?.uid || '';
      const cleanMeal: MealEntry = {
        id: mealId,
        userId: uid,
        dateKey: normalizeDateKey(mealInput.dateKey, todayKey),
        mealType: normalizeMealType(mealInput.mealType),
        title: String(mealInput.title ?? '').trim().slice(0, 120) || 'Posiłek',
        rawInput: String(mealInput.rawInput ?? '').trim().slice(0, 1000),
        source: normalizeMealSource(mealInput.source),
        aiNotes: String(mealInput.aiNotes ?? '').trim().slice(0, 600),
        ingredients: sanitizeMealIngredients(mealInput.ingredients),
        totalCalories: safeFiniteNumber(mealInput.totalCalories, 0, 0, 10000, 0),
        totalProtein: safeFiniteNumber(mealInput.totalProtein, 0, 0, 600, 1),
        totalCarbs: safeFiniteNumber(mealInput.totalCarbs, 0, 0, 1200, 1),
        totalFat: safeFiniteNumber(mealInput.totalFat, 0, 0, 500, 1),
        createdAtMs: Date.now(),
      };

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          meals: [cleanMeal, ...prev.meals],
        }));
        return cleanMeal;
      }

      if (!firebaseUser) return null;
      const path = `users/${firebaseUser.uid}/meals/${mealId}`;
      try {
        await ensureUserProfileDoc();
        await setDoc(
          doc(db, 'users', firebaseUser.uid, 'meals', mealId),
          stripUndefinedDeep({
            userId: firebaseUser.uid,
            dateKey: cleanMeal.dateKey,
            mealType: cleanMeal.mealType,
            title: cleanMeal.title,
            rawInput: cleanMeal.rawInput,
            source: cleanMeal.source,
            ingredients: cleanMeal.ingredients,
            totalCalories: cleanMeal.totalCalories,
            totalProtein: cleanMeal.totalProtein,
            totalCarbs: cleanMeal.totalCarbs,
            totalFat: cleanMeal.totalFat,
            aiNotes: cleanMeal.aiNotes,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
          { merge: true }
        );
        return cleanMeal;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
        return null;
      }
    },
    [demoState.profile.userId, ensureUserProfileDoc, firebaseUser, isDemoMode, todayKey]
  );

  const restoreMeal = useCallback(
    async (meal: MealEntry) => {
      const uid = isDemoMode ? demoState.profile.userId : firebaseUser?.uid || '';
      const cleanId = String(meal.id || makeSafeId('meal')).trim();
      const restored: MealEntry = {
        id: cleanId,
        userId: uid,
        dateKey: normalizeDateKey(meal.dateKey, todayKey),
        mealType: normalizeMealType(meal.mealType),
        title: String(meal.title ?? '').trim().slice(0, 120) || 'Posiłek',
        rawInput: String(meal.rawInput ?? '').trim().slice(0, 1000),
        source: normalizeMealSource(meal.source),
        aiNotes: String(meal.aiNotes ?? '').trim().slice(0, 600),
        ingredients: sanitizeMealIngredients(meal.ingredients),
        totalCalories: safeFiniteNumber(meal.totalCalories, 0, 0, 10000, 0),
        totalProtein: safeFiniteNumber(meal.totalProtein, 0, 0, 600, 1),
        totalCarbs: safeFiniteNumber(meal.totalCarbs, 0, 0, 1200, 1),
        totalFat: safeFiniteNumber(meal.totalFat, 0, 0, 500, 1),
        createdAtMs: Number.isFinite(meal.createdAtMs) ? meal.createdAtMs : Date.now(),
      };

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          meals: [restored, ...prev.meals.filter((m) => m.id !== cleanId)],
        }));
        return;
      }

      if (!firebaseUser) return;
      const path = `users/${firebaseUser.uid}/meals/${cleanId}`;
      try {
        await ensureUserProfileDoc();
        await setDoc(
          doc(db, 'users', firebaseUser.uid, 'meals', cleanId),
          stripUndefinedDeep({
            userId: firebaseUser.uid,
            dateKey: restored.dateKey,
            mealType: restored.mealType,
            title: restored.title,
            rawInput: restored.rawInput,
            source: restored.source,
            ingredients: restored.ingredients,
            totalCalories: restored.totalCalories,
            totalProtein: restored.totalProtein,
            totalCarbs: restored.totalCarbs,
            totalFat: restored.totalFat,
            aiNotes: restored.aiNotes,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
          { merge: true }
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [demoState.profile.userId, ensureUserProfileDoc, firebaseUser, isDemoMode, todayKey]
  );

  const deleteMeal = useCallback(
    async (mealId: string) => {
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          meals: prev.meals.filter((m) => m.id !== mealId),
        }));
        return;
      }
      if (!firebaseUser) return;
      const path = `users/${firebaseUser.uid}/meals/${mealId}`;
      try {
        await deleteDoc(doc(db, 'users', firebaseUser.uid, 'meals', mealId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [firebaseUser, isDemoMode]
  );

  const selectActiveWorkoutPlan = useCallback(
    async (planId: string) => {
      const cleanId = String(planId || '').trim().slice(0, 128);
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          profile: {
            ...prev.profile,
            activePlanId: cleanId,
            activeDayIndex: 0,
            nextWorkoutIndex: 0,
          },
        }));
        return;
      }

      if (!firebaseUser) return;
      const path = `users/${firebaseUser.uid}`;
      try {
        await upsertUserProfileFields({
          activePlanId: cleanId,
          activeDayIndex: 0,
          nextWorkoutIndex: 0,
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [firebaseUser, isDemoMode, upsertUserProfileFields]
  );

  const createWorkoutPlan = useCallback(
    async (input: Pick<WorkoutPlan, 'name' | 'notes' | 'days'>): Promise<WorkoutPlan> => {
      const uid = isDemoMode ? demoState.profile.userId : firebaseUser?.uid || '';
      const planId = makeSafeId('plan');
      const nowMs = Date.now();
      const sanitizedDays = sanitizeWorkoutDays(input.days);
      const cleanPlan: WorkoutPlan = {
        id: planId,
        userId: uid,
        name: String(input.name ?? '').trim().slice(0, 100) || 'Mój plan treningowy',
        notes: String(input.notes ?? '').trim().slice(0, 600),
        days: sanitizedDays,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
      };

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          plans: [cleanPlan, ...prev.plans],
          profile: {
            ...prev.profile,
            activePlanId: planId,
            activeDayIndex: 0,
            nextWorkoutIndex: 0,
          },
        }));
        return cleanPlan;
      }

      if (!firebaseUser) return cleanPlan;
      const planPath = `users/${firebaseUser.uid}/workoutPlans/${planId}`;
      try {
        await ensureUserProfileDoc();
        await setDoc(
          doc(db, 'users', firebaseUser.uid, 'workoutPlans', planId),
          stripUndefinedDeep({
            userId: firebaseUser.uid,
            name: cleanPlan.name,
            notes: cleanPlan.notes,
            days: cleanPlan.days,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
          { merge: true }
        );
        await upsertUserProfileFields({
          activePlanId: planId,
          activeDayIndex: 0,
          nextWorkoutIndex: 0,
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, planPath);
        throw error;
      }
      return cleanPlan;
    },
    [demoState.profile.userId, ensureUserProfileDoc, firebaseUser, isDemoMode, upsertUserProfileFields]
  );

  const updateWorkoutPlan = useCallback(
    async (planId: string, nextPlan: Pick<WorkoutPlan, 'name' | 'notes' | 'days'>) => {
      const cleanId = String(planId || '').trim();
      if (!cleanId) return;
      const sanitized = {
        name: String(nextPlan.name ?? '').trim().slice(0, 100) || 'Mój plan treningowy',
        notes: String(nextPlan.notes ?? '').trim().slice(0, 600),
        days: sanitizeWorkoutDays(nextPlan.days),
      };

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          plans: prev.plans.map((p) =>
            p.id === cleanId ? { ...p, ...sanitized, updatedAtMs: Date.now() } : p
          ),
        }));
        return;
      }

      if (!firebaseUser) return;
      const docRef = doc(db, 'users', firebaseUser.uid, 'workoutPlans', cleanId);
      const path = `users/${firebaseUser.uid}/workoutPlans/${cleanId}`;
      try {
        await ensureUserProfileDoc();
        const existing = await getDoc(docRef);
        if (existing.exists()) {
          await setDoc(
            docRef,
            stripUndefinedDeep({
              ...sanitized,
              updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        } else {
          await setDoc(
            docRef,
            stripUndefinedDeep({
              userId: firebaseUser.uid,
              ...sanitized,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
        throw error;
      }
    },
    [ensureUserProfileDoc, firebaseUser, isDemoMode]
  );

  const saveWorkoutPlan = useCallback(
    async (nextPlan: Pick<WorkoutPlan, 'name' | 'notes' | 'days'>) => {
      if (activePlan?.id) {
        await updateWorkoutPlan(activePlan.id, nextPlan);
      } else {
        await createWorkoutPlan(nextPlan);
      }
    },
    [activePlan?.id, createWorkoutPlan, updateWorkoutPlan]
  );

  const duplicateWorkoutPlan = useCallback(
    async (planId: string): Promise<WorkoutPlan | null> => {
      const source = activeWorkoutPlans.find((p) => p.id === planId);
      if (!source) return null;
      const cloned = cloneWorkoutPlanForDuplication(source);
      return await createWorkoutPlan(cloned);
    },
    [activeWorkoutPlans, createWorkoutPlan]
  );

  const deleteWorkoutPlan = useCallback(
    async (planId: string) => {
      const cleanId = String(planId || '').trim();
      if (!cleanId) return;
      const remaining = activeWorkoutPlans.filter((p) => p.id !== cleanId);
      const nextActiveId =
        activePlanId === cleanId || activeProfile?.activePlanId === cleanId
          ? remaining[0]?.id || ''
          : activeProfile?.activePlanId || remaining[0]?.id || '';

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          plans: prev.plans.filter((p) => p.id !== cleanId),
          profile: {
            ...prev.profile,
            activePlanId: nextActiveId,
            activeDayIndex: 0,
            nextWorkoutIndex: 0,
          },
        }));
        return;
      }

      if (!firebaseUser) return;
      const path = `users/${firebaseUser.uid}/workoutPlans/${cleanId}`;
      try {
        await deleteDoc(doc(db, 'users', firebaseUser.uid, 'workoutPlans', cleanId));
        if (activePlanId === cleanId || activeProfile?.activePlanId === cleanId) {
          await upsertUserProfileFields({
            activePlanId: nextActiveId,
            activeDayIndex: 0,
            nextWorkoutIndex: 0,
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
        throw error;
      }
    },
    [
      activePlanId,
      activeProfile?.activePlanId,
      activeWorkoutPlans,
      firebaseUser,
      isDemoMode,
      upsertUserProfileFields,
    ]
  );

  const restoreWorkoutPlan = useCallback(
    async (plan: WorkoutPlan, makeActive = true) => {
      const cleanId = String(plan.id || makeSafeId('plan')).trim();
      const uid = isDemoMode ? demoState.profile.userId : firebaseUser?.uid || '';
      const cleanDays = sanitizeWorkoutDays(plan.days);
      const restored: WorkoutPlan = {
        id: cleanId,
        userId: uid,
        name: String(plan.name ?? '').trim().slice(0, 100) || 'Przywrócony plan',
        notes: String(plan.notes ?? '').trim().slice(0, 600),
        days: cleanDays,
        createdAtMs: Number.isFinite(plan.createdAtMs) ? plan.createdAtMs : Date.now(),
        updatedAtMs: Date.now(),
      };

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          plans: [restored, ...prev.plans.filter((p) => p.id !== cleanId)],
          profile: makeActive
            ? { ...prev.profile, activePlanId: cleanId, activeDayIndex: 0, nextWorkoutIndex: 0 }
            : prev.profile,
        }));
        return;
      }

      if (!firebaseUser) return;
      const path = `users/${firebaseUser.uid}/workoutPlans/${cleanId}`;
      try {
        await ensureUserProfileDoc();
        await setDoc(
          doc(db, 'users', firebaseUser.uid, 'workoutPlans', cleanId),
          stripUndefinedDeep({
            userId: firebaseUser.uid,
            name: restored.name,
            notes: restored.notes,
            days: restored.days,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
          { merge: true }
        );
        if (makeActive) {
          await upsertUserProfileFields({
            activePlanId: cleanId,
            activeDayIndex: 0,
            nextWorkoutIndex: 0,
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [demoState.profile.userId, ensureUserProfileDoc, firebaseUser, isDemoMode, upsertUserProfileFields]
  );

  const saveTodayAdaptation = useCallback(
    async (input: Omit<WorkoutAdaptation, 'id' | 'userId' | 'dateKey' | 'status'>) => {
      const uid = isDemoMode ? demoState.profile.userId : firebaseUser?.uid || '';
      const safeTodayKey = normalizeDateKey(todayKey, getTodayDateKey());
      const clean: WorkoutAdaptation = {
        id: safeTodayKey,
        userId: uid,
        dateKey: safeTodayKey,
        baseDayName: String(input.baseDayName ?? '').trim().slice(0, 100) || 'Dzisiejszy trening',
        intensityLevel: normalizeIntensityLevel(input.intensityLevel),
        rationale: String(input.rationale ?? '').trim().slice(0, 1200) || 'Dopasowano trening.',
        nutritionContext: String(input.nutritionContext ?? '').trim().slice(0, 400),
        sleepContext: String(input.sleepContext ?? '').trim().slice(0, 400),
        adaptedExercises: sanitizeAdaptedExercises(input.adaptedExercises),
        status: 'proposed',
      };

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          adaptations: { ...prev.adaptations, [safeTodayKey]: clean },
        }));
        return;
      }

      if (!firebaseUser) return;
      const docRef = doc(db, 'users', firebaseUser.uid, 'workoutAdaptations', safeTodayKey);
      const path = `users/${firebaseUser.uid}/workoutAdaptations/${safeTodayKey}`;
      try {
        await ensureUserProfileDoc();
        const existing = await getDoc(docRef);
        if (existing.exists()) {
          if (existing.data().status === 'completed') {
            throw new Error('Dzisiejszy trening został już oznaczony jako ukończony.');
          }
          await setDoc(
            docRef,
            stripUndefinedDeep({
              baseDayName: clean.baseDayName,
              intensityLevel: clean.intensityLevel,
              rationale: clean.rationale,
              nutritionContext: clean.nutritionContext,
              sleepContext: clean.sleepContext,
              adaptedExercises: clean.adaptedExercises,
              status: 'proposed',
              updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        } else {
          await setDoc(
            docRef,
            stripUndefinedDeep({
              userId: firebaseUser.uid,
              dateKey: safeTodayKey,
              baseDayName: clean.baseDayName,
              intensityLevel: clean.intensityLevel,
              rationale: clean.rationale,
              nutritionContext: clean.nutritionContext,
              sleepContext: clean.sleepContext,
              adaptedExercises: clean.adaptedExercises,
              status: 'proposed',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [demoState.profile.userId, ensureUserProfileDoc, firebaseUser, isDemoMode, todayKey]
  );

  const updateAdaptationStatus = useCallback(
    async (status: 'accepted' | 'completed') => {
      const safeTodayKey = normalizeDateKey(todayKey, getTodayDateKey());
      if (isDemoMode) {
        setDemoState((prev) => {
          const current = prev.adaptations[safeTodayKey];
          if (!current || current.status === 'completed') return prev;
          return {
            ...prev,
            adaptations: {
              ...prev.adaptations,
              [safeTodayKey]: { ...current, status },
            },
          };
        });
        return;
      }

      if (!firebaseUser) return;
      const docRef = doc(db, 'users', firebaseUser.uid, 'workoutAdaptations', safeTodayKey);
      const path = `users/${firebaseUser.uid}/workoutAdaptations/${safeTodayKey}`;
      try {
        const existing = await getDoc(docRef);
        if (!existing.exists() || existing.data().status === 'completed') {
          return;
        }
        await setDoc(
          docRef,
          stripUndefinedDeep({
            status,
            updatedAt: serverTimestamp(),
          }),
          { merge: true }
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [firebaseUser, isDemoMode, todayKey]
  );

  const applyAutopilotWorkoutAdjustment = useCallback(
    async (input: Omit<WorkoutAdaptation, 'id' | 'userId' | 'dateKey' | 'status'>) => {
      if (todayAdaptation?.status === 'completed') return;
      await saveTodayAdaptation(input);
      await updateAdaptationStatus('accepted');
    },
    [saveTodayAdaptation, todayAdaptation?.status, updateAdaptationStatus]
  );

  const addSleepLog = useCallback(
    async (input: Omit<SleepLog, 'id' | 'userId' | 'createdAtMs'>) => {
      const sleepId = makeSafeId('sleep');
      const uid = isDemoMode ? demoState.profile.userId : firebaseUser?.uid || '';
      const clean: SleepLog = {
        id: sleepId,
        userId: uid,
        dateKey: normalizeDateKey(input.dateKey, todayKey),
        bedTime: String(input.bedTime ?? '23:00').trim().slice(0, 10) || '23:00',
        wakeTime: String(input.wakeTime ?? '07:00').trim().slice(0, 10) || '07:00',
        durationHours: safeFiniteNumber(input.durationHours, 7, 0, 24, 1),
        feeling: String(input.feeling ?? '').trim().slice(0, 400),
        source: normalizeSleepSource(input.source),
        recoveryScore: safeFiniteNumber(input.recoveryScore, 7, 1, 10, 0),
        aiSummary: String(input.aiSummary ?? '').trim().slice(0, 1000),
        trainingRecommendation: String(input.trainingRecommendation ?? '').trim().slice(0, 800),
        createdAtMs: Date.now(),
      };

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          sleepLogs: [clean, ...prev.sleepLogs],
        }));
        return;
      }

      if (!firebaseUser) return;
      const path = `users/${firebaseUser.uid}/sleepLogs/${sleepId}`;
      try {
        await ensureUserProfileDoc();
        await setDoc(
          doc(db, 'users', firebaseUser.uid, 'sleepLogs', sleepId),
          stripUndefinedDeep({
            userId: firebaseUser.uid,
            dateKey: clean.dateKey,
            bedTime: clean.bedTime,
            wakeTime: clean.wakeTime,
            durationHours: clean.durationHours,
            feeling: clean.feeling,
            source: clean.source,
            recoveryScore: clean.recoveryScore,
            aiSummary: clean.aiSummary,
            trainingRecommendation: clean.trainingRecommendation,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
          { merge: true }
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    },
    [demoState.profile.userId, ensureUserProfileDoc, firebaseUser, isDemoMode, todayKey]
  );

  const deleteSleepLog = useCallback(
    async (sleepId: string) => {
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          sleepLogs: prev.sleepLogs.filter((s) => s.id !== sleepId),
        }));
        return;
      }
      if (!firebaseUser) return;
      const path = `users/${firebaseUser.uid}/sleepLogs/${sleepId}`;
      try {
        await deleteDoc(doc(db, 'users', firebaseUser.uid, 'sleepLogs', sleepId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [firebaseUser, isDemoMode]
  );

  const addCustomExercise = useCallback(
    async (
      input: Omit<ExerciseLibraryItem, 'id' | 'isCustom' | 'userId'>
    ): Promise<ExerciseLibraryItem> => {
      const exerciseId = makeSafeId('cex');
      const uid = isDemoMode ? demoState.profile.userId : firebaseUser?.uid || '';
      const safeGroup: MuscleGroup = VALID_MUSCLE_GROUPS.has(input.muscleGroup)
        ? input.muscleGroup
        : 'klatka';
      const cleanName = String(input.name || '').trim().slice(0, 100) || 'Własne ćwiczenie';
      const rawCue = String(input.cue || '').trim().slice(0, 260);
      const safeEquipment = inferExerciseEquipment(cleanName, rawCue, input.equipment);
      const { cleanCue } = extractEquipmentFromCue(rawCue);
      const persistedCue = encodeEquipmentInCue(cleanCue, safeEquipment);
      const cleanItem: ExerciseLibraryItem = {
        id: exerciseId,
        userId: uid,
        name: cleanName,
        muscleGroup: safeGroup,
        equipment: safeEquipment,
        cue: cleanCue || 'Kontroluj fazę opuszczania i utrzymuj pełny zakres ruchu.',
        defaultReps: String(input.defaultReps || '').trim().slice(0, 30) || '8-12',
        defaultSets: safeFiniteNumber(input.defaultSets, 3, 1, 20, 0),
        defaultRestSec: safeFiniteNumber(input.defaultRestSec, 90, 15, 600, 0),
        isCustom: true,
      };

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          customExercises: [cleanItem, ...prev.customExercises],
        }));
        return cleanItem;
      }

      if (!firebaseUser) return cleanItem;
      const path = `users/${firebaseUser.uid}/customExercises/${exerciseId}`;
      try {
        await ensureUserProfileDoc();
        await setDoc(
          doc(db, 'users', firebaseUser.uid, 'customExercises', exerciseId),
          stripUndefinedDeep({
            userId: firebaseUser.uid,
            name: cleanItem.name,
            muscleGroup: cleanItem.muscleGroup,
            cue: persistedCue,
            defaultReps: cleanItem.defaultReps,
            defaultSets: cleanItem.defaultSets,
            defaultRestSec: cleanItem.defaultRestSec,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
          { merge: true }
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
      return cleanItem;
    },
    [demoState.profile.userId, ensureUserProfileDoc, firebaseUser, isDemoMode]
  );

  const deleteCustomExercise = useCallback(
    async (exerciseId: string) => {
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          customExercises: prev.customExercises.filter((ex) => ex.id !== exerciseId),
        }));
        return;
      }
      if (!firebaseUser) return;
      const path = `users/${firebaseUser.uid}/customExercises/${exerciseId}`;
      try {
        await deleteDoc(doc(db, 'users', firebaseUser.uid, 'customExercises', exerciseId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [firebaseUser, isDemoMode]
  );

  const addCustomQuickProduct = useCallback(
    async (
      input: Omit<QuickMacroProduct, 'id' | 'isCustom' | 'userId'>
    ): Promise<QuickMacroProduct> => {
      const productId = makeSafeId('cqp');
      const uid = isDemoMode ? demoState.profile.userId : firebaseUser?.uid || '';
      const safeCategory: QuickMacroCategory = VALID_QUICK_MACRO_CATEGORIES.has(input.category)
        ? input.category
        : 'protein';
      const cleanGrams = safeFiniteNumber(input.baseGrams, 100, 1, 2000, 0);
      const cleanProduct: QuickMacroProduct = {
        id: productId,
        userId: uid,
        name: String(input.name || '').trim().slice(0, 80) || 'Własny produkt',
        category: safeCategory,
        portionLabel: String(input.portionLabel || '').trim().slice(0, 40) || `${cleanGrams}g`,
        baseGrams: cleanGrams,
        calories: safeFiniteNumber(input.calories, 0, 0, 5000, 0),
        protein: safeFiniteNumber(input.protein, 0, 0, 300, 1),
        carbs: safeFiniteNumber(input.carbs, 0, 0, 600, 1),
        fat: safeFiniteNumber(input.fat, 0, 0, 300, 1),
        isCustom: true,
      };

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          customQuickProducts: [cleanProduct, ...prev.customQuickProducts],
        }));
        return cleanProduct;
      }

      if (!firebaseUser) return cleanProduct;
      const path = `users/${firebaseUser.uid}/customQuickProducts/${productId}`;
      try {
        await ensureUserProfileDoc();
        await setDoc(
          doc(db, 'users', firebaseUser.uid, 'customQuickProducts', productId),
          stripUndefinedDeep({
            userId: firebaseUser.uid,
            name: cleanProduct.name,
            category: cleanProduct.category,
            portionLabel: cleanProduct.portionLabel,
            baseGrams: cleanProduct.baseGrams,
            calories: cleanProduct.calories,
            protein: cleanProduct.protein,
            carbs: cleanProduct.carbs,
            fat: cleanProduct.fat,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
          { merge: true }
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
      return cleanProduct;
    },
    [demoState.profile.userId, ensureUserProfileDoc, firebaseUser, isDemoMode]
  );

  const deleteCustomQuickProduct = useCallback(
    async (productId: string) => {
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          customQuickProducts: prev.customQuickProducts.filter((p) => p.id !== productId),
        }));
        return;
      }
      if (!firebaseUser) return;
      const path = `users/${firebaseUser.uid}/customQuickProducts/${productId}`;
      try {
        await deleteDoc(doc(db, 'users', firebaseUser.uid, 'customQuickProducts', productId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [firebaseUser, isDemoMode]
  );

  const addChatMessage = useCallback(
    async (role: ChatRole, content: string): Promise<ChatMessage> => {
      const messageId = makeSafeId('msg');
      const uid = isDemoMode ? demoState.profile.userId : firebaseUser?.uid || '';
      const cleanContent = content.trim().slice(0, 4000);
      const createdAtMs = Date.now();
      const cleanMsg: ChatMessage = {
        id: messageId,
        userId: uid,
        role,
        content: cleanContent,
        createdAtMs,
      };

      if (!cleanContent) return cleanMsg;

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          chatMessages: [...prev.chatMessages, cleanMsg],
        }));
        return cleanMsg;
      }

      if (!firebaseUser) return cleanMsg;
      const path = `users/${firebaseUser.uid}/chatMessages/${messageId}`;
      try {
        await ensureUserProfileDoc();
        await setDoc(
          doc(db, 'users', firebaseUser.uid, 'chatMessages', messageId),
          stripUndefinedDeep({
            userId: firebaseUser.uid,
            role,
            content: cleanContent,
            createdAtMs,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
          { merge: true }
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
      return cleanMsg;
    },
    [demoState.profile.userId, ensureUserProfileDoc, firebaseUser, isDemoMode]
  );

  const clearChatHistory = useCallback(async () => {
    if (isDemoMode) {
      setDemoState((prev) => ({
        ...prev,
        chatMessages: [],
      }));
      return;
    }

    if (!firebaseUser) return;
    const uid = firebaseUser.uid;
    const toDelete = chatMessages.map((m) => m.id);
    if (toDelete.length === 0) return;

    const path = `users/${uid}/chatMessages`;
    try {
      const chunkSize = 400;
      for (let i = 0; i < toDelete.length; i += chunkSize) {
        const batch = writeBatch(db);
        const slice = toDelete.slice(i, i + chunkSize);
        for (const msgId of slice) {
          batch.delete(doc(db, 'users', uid, 'chatMessages', msgId));
        }
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }, [chatMessages, firebaseUser, isDemoMode]);

  const logExerciseSet = useCallback(
    async (input: {
      exerciseName: string;
      weightKg: number;
      reps: number;
    }): Promise<{ stat: ExerciseStat; previousStat: ExerciseStat | null; isNewPr: boolean }> => {
      const uid = isDemoMode ? demoState.profile.userId : firebaseUser?.uid || '';
      const key = normalizeExerciseKey(input.exerciseName);
      const currentStat = (isDemoMode ? demoState.exerciseStats : exerciseStats)[key] || null;
      const previousStatSnapshot: ExerciseStat | null = currentStat
        ? {
            ...currentStat,
            recentSets: currentStat.recentSets.map((s) => ({ ...s })),
          }
        : null;
      const { nextStat, isNewPr } = applyLoggedSetToStat(currentStat, {
        userId: uid,
        exerciseName: input.exerciseName,
        weightKg: input.weightKg,
        reps: input.reps,
        dateKey: todayKey,
      });

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          exerciseStats: {
            ...prev.exerciseStats,
            [key]: nextStat,
          },
        }));
        return { stat: nextStat, previousStat: previousStatSnapshot, isNewPr };
      }

      if (!firebaseUser) {
        return { stat: nextStat, previousStat: previousStatSnapshot, isNewPr };
      }

      const docRef = doc(db, 'users', firebaseUser.uid, 'exerciseStats', key);
      const path = `users/${firebaseUser.uid}/exerciseStats/${key}`;
      const safeTodayKey = normalizeDateKey(todayKey, getTodayDateKey());
      const cleanRecentSets = nextStat.recentSets.slice(0, 30).map((s) => ({
        dateKey: normalizeDateKey(s.dateKey, safeTodayKey),
        weightKg: safeFiniteNumber(s.weightKg, 0, 0, 600, 2),
        reps: safeFiniteNumber(s.reps, 1, 1, 500, 0),
        loggedAtMs: safeFiniteNumber(s.loggedAtMs, Date.now(), 0, 9_999_999_999_999, 0),
      }));
      try {
        await ensureUserProfileDoc();
        const existingSnap = await getDoc(docRef);
        if (existingSnap.exists()) {
          await setDoc(
            docRef,
            stripUndefinedDeep({
              exerciseName: nextStat.exerciseName,
              lastWeightKg: safeFiniteNumber(nextStat.lastWeightKg, 0, 0, 600, 2),
              lastReps: safeFiniteNumber(nextStat.lastReps, 1, 1, 500, 0),
              lastDateKey: normalizeDateKey(nextStat.lastDateKey, safeTodayKey),
              prWeightKg: safeFiniteNumber(nextStat.prWeightKg, 0, 0, 600, 2),
              prReps: safeFiniteNumber(nextStat.prReps, 1, 1, 500, 0),
              prDateKey: normalizeDateKey(nextStat.prDateKey, safeTodayKey),
              recentSets: cleanRecentSets,
              updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        } else {
          await setDoc(
            docRef,
            stripUndefinedDeep({
              userId: firebaseUser.uid,
              exerciseKey: nextStat.exerciseKey,
              exerciseName: nextStat.exerciseName,
              lastWeightKg: safeFiniteNumber(nextStat.lastWeightKg, 0, 0, 600, 2),
              lastReps: safeFiniteNumber(nextStat.lastReps, 1, 1, 500, 0),
              lastDateKey: normalizeDateKey(nextStat.lastDateKey, safeTodayKey),
              prWeightKg: safeFiniteNumber(nextStat.prWeightKg, 0, 0, 600, 2),
              prReps: safeFiniteNumber(nextStat.prReps, 1, 1, 500, 0),
              prDateKey: normalizeDateKey(nextStat.prDateKey, safeTodayKey),
              recentSets: cleanRecentSets,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }

      return { stat: nextStat, previousStat: previousStatSnapshot, isNewPr };
    },
    [
      demoState.exerciseStats,
      demoState.profile.userId,
      ensureUserProfileDoc,
      exerciseStats,
      firebaseUser,
      isDemoMode,
      todayKey,
    ]
  );

  const restoreExerciseStat = useCallback(
    async (exerciseKey: string, previousStat: ExerciseStat | null) => {
      const cleanKey = String(exerciseKey || '').trim();
      if (!cleanKey) return;

      if (isDemoMode) {
        setDemoState((prev) => {
          const nextStats = { ...prev.exerciseStats };
          if (previousStat) {
            nextStats[cleanKey] = previousStat;
          } else {
            delete nextStats[cleanKey];
          }
          return {
            ...prev,
            exerciseStats: nextStats,
          };
        });
        return;
      }

      if (!firebaseUser) return;
      const docRef = doc(db, 'users', firebaseUser.uid, 'exerciseStats', cleanKey);
      const path = `users/${firebaseUser.uid}/exerciseStats/${cleanKey}`;
      try {
        if (!previousStat) {
          await deleteDoc(docRef);
        } else {
          const safeTodayKey = normalizeDateKey(todayKey, getTodayDateKey());
          const cleanRecentSets = previousStat.recentSets.slice(0, 30).map((s) => ({
            dateKey: normalizeDateKey(s.dateKey, safeTodayKey),
            weightKg: safeFiniteNumber(s.weightKg, 0, 0, 600, 2),
            reps: safeFiniteNumber(s.reps, 1, 1, 500, 0),
            loggedAtMs: safeFiniteNumber(s.loggedAtMs, Date.now(), 0, 9_999_999_999_999, 0),
          }));
          await setDoc(
            docRef,
            stripUndefinedDeep({
              userId: firebaseUser.uid,
              exerciseKey: previousStat.exerciseKey || cleanKey,
              exerciseName: previousStat.exerciseName,
              lastWeightKg: safeFiniteNumber(previousStat.lastWeightKg, 0, 0, 600, 2),
              lastReps: safeFiniteNumber(previousStat.lastReps, 1, 1, 500, 0),
              lastDateKey: normalizeDateKey(previousStat.lastDateKey, safeTodayKey),
              prWeightKg: safeFiniteNumber(previousStat.prWeightKg, 0, 0, 600, 2),
              prReps: safeFiniteNumber(previousStat.prReps, 1, 1, 500, 0),
              prDateKey: normalizeDateKey(previousStat.prDateKey, safeTodayKey),
              recentSets: cleanRecentSets,
              updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [firebaseUser, isDemoMode, todayKey]
  );

  const toggleFavoriteMeal = useCallback(
    async (meal: MealEntry): Promise<{ added: boolean }> => {
      const existingFav = findFavoriteForMeal(activeFavoriteMeals, meal);
      if (existingFav) {
        if (isDemoMode) {
          setDemoState((prev) => ({
            ...prev,
            favoriteMeals: prev.favoriteMeals.filter((f) => f.id !== existingFav.id),
          }));
          return { added: false };
        }
        if (!firebaseUser) return { added: false };
        const path = `users/${firebaseUser.uid}/favorite_meals/${existingFav.id}`;
        try {
          await deleteDoc(doc(db, 'users', firebaseUser.uid, 'favorite_meals', existingFav.id));
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, path);
        }
        return { added: false };
      }

      const favoriteId = makeSafeId('fav');
      const uid = isDemoMode ? demoState.profile.userId : firebaseUser?.uid || '';
      const favInput = buildFavoriteInputFromMeal(meal);
      const cleanFav: FavoriteMeal = {
        ...favInput,
        id: favoriteId,
        userId: uid,
        createdAtMs: Date.now(),
      };

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          favoriteMeals: [cleanFav, ...prev.favoriteMeals],
        }));
        return { added: true };
      }

      if (!firebaseUser) return { added: true };
      const path = `users/${firebaseUser.uid}/favorite_meals/${favoriteId}`;
      try {
        await ensureUserProfileDoc();
        await setDoc(
          doc(db, 'users', firebaseUser.uid, 'favorite_meals', favoriteId),
          stripUndefinedDeep({
            userId: firebaseUser.uid,
            sourceMealKey: cleanFav.sourceMealKey,
            mealType: normalizeMealType(cleanFav.mealType),
            title: String(cleanFav.title ?? '').trim().slice(0, 120) || 'Ulubiony posiłek',
            rawInput: String(cleanFav.rawInput ?? '').trim().slice(0, 1000),
            source: normalizeMealSource(cleanFav.source),
            ingredients: sanitizeMealIngredients(cleanFav.ingredients),
            totalCalories: safeFiniteNumber(cleanFav.totalCalories, 0, 0, 10000, 0),
            totalProtein: safeFiniteNumber(cleanFav.totalProtein, 0, 0, 600, 1),
            totalCarbs: safeFiniteNumber(cleanFav.totalCarbs, 0, 0, 1200, 1),
            totalFat: safeFiniteNumber(cleanFav.totalFat, 0, 0, 500, 1),
            aiNotes: String(cleanFav.aiNotes ?? '').trim().slice(0, 600),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
          { merge: true }
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
      return { added: true };
    },
    [activeFavoriteMeals, demoState.profile.userId, ensureUserProfileDoc, firebaseUser, isDemoMode]
  );

  const deleteFavoriteMeal = useCallback(
    async (favoriteId: string) => {
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          favoriteMeals: prev.favoriteMeals.filter((f) => f.id !== favoriteId),
        }));
        return;
      }
      if (!firebaseUser) return;
      const path = `users/${firebaseUser.uid}/favorite_meals/${favoriteId}`;
      try {
        await deleteDoc(doc(db, 'users', firebaseUser.uid, 'favorite_meals', favoriteId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [firebaseUser, isDemoMode]
  );

  const relogFavoriteMeal = useCallback(
    async (favorite: FavoriteMeal) => {
      await addMeal(buildMealInputFromFavorite(favorite, todayKey));
    },
    [addMeal, todayKey]
  );

  const copyYesterdayMeals = useCallback(async (): Promise<number> => {
    if (yesterdayMeals.length === 0) return 0;

    if (isDemoMode) {
      const uid = demoState.profile.userId;
      const now = Date.now();
      const copiedEntries: MealEntry[] = yesterdayMeals.map((m, idx) => ({
        ...buildCopiedMealForToday(m, todayKey),
        id: makeSafeId('meal'),
        userId: uid,
        createdAtMs: now + idx,
      }));
      setDemoState((prev) => ({
        ...prev,
        meals: [...copiedEntries, ...prev.meals],
      }));
      return copiedEntries.length;
    }

    if (!firebaseUser) return 0;
    const uid = firebaseUser.uid;
    const safeTodayKey = normalizeDateKey(todayKey, getTodayDateKey());
    const path = `users/${uid}/meals`;
    try {
      await ensureUserProfileDoc();
      const batch = writeBatch(db);
      for (const m of yesterdayMeals) {
        const mealId = makeSafeId('meal');
        const payload = buildCopiedMealForToday(m, safeTodayKey);
        batch.set(
          doc(db, 'users', uid, 'meals', mealId),
          stripUndefinedDeep({
            userId: uid,
            dateKey: normalizeDateKey(payload.dateKey, safeTodayKey),
            mealType: normalizeMealType(payload.mealType),
            title: String(payload.title ?? '').trim().slice(0, 120) || 'Posiłek',
            rawInput: String(payload.rawInput ?? '').trim().slice(0, 1000),
            source: normalizeMealSource(payload.source),
            ingredients: sanitizeMealIngredients(payload.ingredients),
            totalCalories: safeFiniteNumber(payload.totalCalories, 0, 0, 10000, 0),
            totalProtein: safeFiniteNumber(payload.totalProtein, 0, 0, 600, 1),
            totalCarbs: safeFiniteNumber(payload.totalCarbs, 0, 0, 1200, 1),
            totalFat: safeFiniteNumber(payload.totalFat, 0, 0, 500, 1),
            aiNotes: String(payload.aiNotes ?? '').trim().slice(0, 600),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
          { merge: true }
        );
      }
      await batch.commit();
      return yesterdayMeals.length;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
      return 0;
    }
  }, [demoState.profile.userId, ensureUserProfileDoc, firebaseUser, isDemoMode, todayKey, yesterdayMeals]);

  const logTodayWeight = useCallback(
    async (weightKg: number) => {
      const safeWeight = clampWeightKg(weightKg);

      const computeWeightAutopilotPatch = (
        baseProfile: UserProfile | null,
        existingLogs: WeightLog[],
        uid: string
      ) => {
        const nextEntry: WeightLog = {
          id: todayKey,
          userId: uid,
          dateKey: todayKey,
          weightKg: safeWeight,
        };
        const filtered = existingLogs.filter((entry) => entry.dateKey !== todayKey);
        const nextLogs = [nextEntry, ...filtered].sort((a, b) =>
          b.dateKey.localeCompare(a.dateKey)
        );

        if (!baseProfile?.autopilotEnabled) {
          return { nextLogs, profilePatch: { weightKg: safeWeight } };
        }

        const plan = calculateScienceBackedMacros({
          profile: { ...baseProfile, weightKg: safeWeight },
          dailyStepsByDate: activeDailyStepsByDate,
          weightLogs: nextLogs,
          todayKey,
        });
        const autopilotState = buildAutopilotState({
          todayKey,
          trigger: 'weight',
          notePl: `Autopilot: zaktualizowano makro na podstawie nowej wagi (${safeWeight.toFixed(1).replace('.', ',')} kg) i kroków (${plan.avgSteps7d.toLocaleString('pl-PL')}/d).`,
          plan,
        });
        const restDayCalorieAdjustment = clampRestDayCalorieAdjustment(
          plan.restMacros.calories - plan.trainingMacros.calories
        );

        return {
          nextLogs,
          profilePatch: {
            weightKg: safeWeight,
            dailyCaloriesGoal: plan.trainingMacros.calories,
            proteinGoal: plan.trainingMacros.protein,
            carbsGoal: plan.trainingMacros.carbs,
            fatGoal: plan.trainingMacros.fat,
            trainingMacros: plan.trainingMacros,
            restMacros: plan.restMacros,
            restDayCalorieAdjustment,
            autopilotState,
          },
        };
      };

      if (isDemoMode) {
        setDemoState((prev) => {
          const { nextLogs, profilePatch } = computeWeightAutopilotPatch(
            prev.profile,
            prev.weightLogs,
            prev.profile.userId
          );
          return {
            ...prev,
            profile: {
              ...prev.profile,
              ...profilePatch,
            },
            weightLogs: nextLogs,
          };
        });
        return;
      }

      if (!firebaseUser) return;
      const uid = firebaseUser.uid;
      const safeTodayKey = normalizeDateKey(todayKey, getTodayDateKey());
      const weightDocRef = doc(db, 'users', uid, 'weightLogs', safeTodayKey);
      const userDocRef = doc(db, 'users', uid);
      const path = `users/${uid}/weightLogs/${safeTodayKey}`;

      const { profilePatch } = computeWeightAutopilotPatch(activeProfile, activeWeightLogs, uid);

      try {
        await ensureUserProfileDoc();
        const existing = await getDoc(weightDocRef);
        const batch = writeBatch(db);
        if (existing.exists()) {
          batch.set(
            weightDocRef,
            stripUndefinedDeep({
              weightKg: safeWeight,
              updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        } else {
          batch.set(
            weightDocRef,
            stripUndefinedDeep({
              userId: uid,
              dateKey: safeTodayKey,
              weightKg: safeWeight,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        }
        batch.set(
          userDocRef,
          stripUndefinedDeep({
            ...profilePatch,
            updatedAt: serverTimestamp(),
          }),
          { merge: true }
        );
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [
      activeDailyStepsByDate,
      activeProfile,
      activeWeightLogs,
      ensureUserProfileDoc,
      firebaseUser,
      isDemoMode,
      todayKey,
    ]
  );

  const saveExerciseNote = useCallback(
    async (exerciseName: string, rawNote: string) => {
      const cleanName = exerciseName.trim().slice(0, 100);
      if (!cleanName) return;
      const exerciseKey = normalizeExerciseKey(cleanName);
      const cleanNote = sanitizeTechnicalNote(rawNote);

      if (isDemoMode) {
        setDemoState((prev) => {
          const nextNotes = { ...prev.exerciseNotes };
          if (cleanNote) {
            nextNotes[exerciseKey] = cleanNote;
          } else {
            delete nextNotes[exerciseKey];
          }
          return {
            ...prev,
            exerciseNotes: nextNotes,
          };
        });
        return;
      }

      if (!firebaseUser) return;
      const uid = firebaseUser.uid;
      const noteDocRef = doc(db, 'users', uid, 'exerciseNotes', exerciseKey);
      const path = `users/${uid}/exerciseNotes/${exerciseKey}`;
      try {
        await ensureUserProfileDoc();
        const existing = await getDoc(noteDocRef);
        if (!cleanNote) {
          if (existing.exists()) {
            await deleteDoc(noteDocRef);
          }
          return;
        }
        if (existing.exists()) {
          await setDoc(
            noteDocRef,
            stripUndefinedDeep({
              exerciseName: cleanName,
              note: cleanNote,
              updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        } else {
          await setDoc(
            noteDocRef,
            stripUndefinedDeep({
              userId: uid,
              exerciseKey,
              exerciseName: cleanName,
              note: cleanNote,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [ensureUserProfileDoc, firebaseUser, isDemoMode]
  );

  const applySurplusSpread = useCallback(
    async (surplusKcal: number, spreadDays: SurplusSpreadDays) => {
      const plan = buildSurplusSpreadPlan(todayKey, surplusKcal, spreadDays);
      if (plan.length === 0) return;

      const plannedKeys = new Set(plan.map((item) => item.dateKey));
      const staleKeys = Object.values(activeCalorieAdjustmentsByDate)
        .filter((adj) => adj.sourceDateKey === todayKey && adj.dateKey > todayKey && !plannedKeys.has(adj.dateKey))
        .map((adj) => adj.dateKey);

      if (isDemoMode) {
        const uid = demoState.profile.userId;
        setDemoState((prev) => {
          const nextAdjustments = { ...prev.dailyCalorieAdjustments };
          for (const stale of staleKeys) {
            delete nextAdjustments[stale];
          }
          for (const item of plan) {
            nextAdjustments[item.dateKey] = {
              userId: uid,
              dateKey: item.dateKey,
              deltaKcal: item.deltaKcal,
              sourceDateKey: item.sourceDateKey,
              sourceSurplusKcal: item.sourceSurplusKcal,
              spreadDays: item.spreadDays,
            };
          }
          return {
            ...prev,
            dailyCalorieAdjustments: nextAdjustments,
          };
        });
        return;
      }

      if (!firebaseUser) return;
      const uid = firebaseUser.uid;
      const safeTodayKey = normalizeDateKey(todayKey, getTodayDateKey());
      const colPath = `users/${uid}/daily_calorie_adjustments`;
      try {
        await ensureUserProfileDoc();
        const existingSnaps = await Promise.all(
          plan.map((item) =>
            getDoc(
              doc(
                db,
                'users',
                uid,
                'daily_calorie_adjustments',
                normalizeDateKey(item.dateKey, safeTodayKey)
              )
            )
          )
        );
        const batch = writeBatch(db);
        plan.forEach((item, idx) => {
          const itemDateKey = normalizeDateKey(item.dateKey, safeTodayKey);
          const docRef = doc(db, 'users', uid, 'daily_calorie_adjustments', itemDateKey);
          if (existingSnaps[idx].exists()) {
            batch.set(
              docRef,
              stripUndefinedDeep({
                deltaKcal: item.deltaKcal,
                sourceDateKey: normalizeDateKey(item.sourceDateKey, safeTodayKey),
                sourceSurplusKcal: item.sourceSurplusKcal,
                spreadDays: item.spreadDays,
                updatedAt: serverTimestamp(),
              }),
              { merge: true }
            );
          } else {
            batch.set(
              docRef,
              stripUndefinedDeep({
                userId: uid,
                dateKey: itemDateKey,
                deltaKcal: item.deltaKcal,
                sourceDateKey: normalizeDateKey(item.sourceDateKey, safeTodayKey),
                sourceSurplusKcal: item.sourceSurplusKcal,
                spreadDays: item.spreadDays,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              }),
              { merge: true }
            );
          }
        });
        for (const stale of staleKeys) {
          batch.delete(doc(db, 'users', uid, 'daily_calorie_adjustments', stale));
        }
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, colPath);
      }
    },
    [
      activeCalorieAdjustmentsByDate,
      demoState.profile.userId,
      ensureUserProfileDoc,
      firebaseUser,
      isDemoMode,
      todayKey,
    ]
  );

  const resetCalorieAdjustments = useCallback(
    async (scope: 'today' | 'upcoming' | 'all' = 'all') => {
      const targetKeys = Object.keys(activeCalorieAdjustmentsByDate).filter((key) => {
        if (scope === 'today') return key === todayKey;
        if (scope === 'upcoming') return key > todayKey;
        return key >= todayKey;
      });
      if (targetKeys.length === 0) return;

      if (isDemoMode) {
        setDemoState((prev) => {
          const nextAdjustments = { ...prev.dailyCalorieAdjustments };
          for (const key of targetKeys) {
            delete nextAdjustments[key];
          }
          return {
            ...prev,
            dailyCalorieAdjustments: nextAdjustments,
          };
        });
        return;
      }

      if (!firebaseUser) return;
      const uid = firebaseUser.uid;
      const colPath = `users/${uid}/daily_calorie_adjustments`;
      try {
        const batch = writeBatch(db);
        for (const key of targetKeys) {
          batch.delete(doc(db, 'users', uid, 'daily_calorie_adjustments', key));
        }
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, colPath);
      }
    },
    [activeCalorieAdjustmentsByDate, firebaseUser, isDemoMode, todayKey]
  );

  const persistTrainingCalendarState = useCallback(
    async (nextState: TrainingCalendarState) => {
      const safeTodayKey = normalizeDateKey(todayKey, getTodayDateKey());
      const sanitized = sanitizeTrainingCalendarState(nextState, safeTodayKey);

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          trainingCalendar: sanitized,
        }));
        return;
      }

      const previous = firestoreTrainingCalendar;
      setFirestoreTrainingCalendar(sanitized);

      if (!firebaseUser) return;
      const uid = firebaseUser.uid;
      const docRef = doc(db, 'users', uid, 'workoutPlans', CALENDAR_STORE_DOC_ID);
      const path = `users/${uid}/workoutPlans/${CALENDAR_STORE_DOC_ID}`;
      const packedDays = [
        stripUndefinedDeep({
          kind: 'calendar_state',
          autoSchedule: sanitized.autoSchedule,
          overrides: sanitized.overrides,
        }),
      ];

      try {
        await ensureUserProfileDoc();
        const existing = await getDoc(docRef);
        if (existing.exists()) {
          await setDoc(
            docRef,
            stripUndefinedDeep({
              name: 'Kalendarz PULSEFORGE',
              notes: 'Automatyczny grafik i ręczne wpisy kalendarza treningowego.',
              days: packedDays,
              updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        } else {
          await setDoc(
            docRef,
            stripUndefinedDeep({
              userId: uid,
              name: 'Kalendarz PULSEFORGE',
              notes: 'Automatyczny grafik i ręczne wpisy kalendarza treningowego.',
              days: packedDays,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        }
      } catch (error) {
        setFirestoreTrainingCalendar(previous);
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [ensureUserProfileDoc, firebaseUser, firestoreTrainingCalendar, isDemoMode, todayKey]
  );

  const saveAutoScheduleConfig = useCallback(
    async (config: AutoScheduleConfig) => {
      await persistTrainingCalendarState({
        ...activeTrainingCalendar,
        autoSchedule: config,
      });
    },
    [activeTrainingCalendar, persistTrainingCalendarState]
  );

  const setCalendarDayOverride = useCallback(
    async (dateKey: string, override: CalendarDayOverride | null) => {
      const safeKey = normalizeDateKey(dateKey, getTodayDateKey());
      const nextOverrides = { ...activeTrainingCalendar.overrides };
      if (!override) {
        delete nextOverrides[safeKey];
      } else {
        nextOverrides[safeKey] = {
          ...override,
          dateKey: safeKey,
        };
      }
      await persistTrainingCalendarState({
        ...activeTrainingCalendar,
        overrides: nextOverrides,
      });
    },
    [activeTrainingCalendar, persistTrainingCalendarState]
  );

  const markFreestyleWorkoutCompleted = useCallback(
    async (sessionName: string) => {
      const cleanName = String(sessionName || '').trim().slice(0, 100) || 'Trening Freestyle';
      const safeTodayKey = normalizeDateKey(todayKey, getTodayDateKey());

      if (isDemoMode) {
        setDemoState((prev) => {
          const currentDayState = normalizeDailyDayType(
            prev.dailyDayTypes[safeTodayKey],
            prev.profile.userId,
            safeTodayKey
          );
          return {
            ...prev,
            dailyDayTypes: {
              ...prev.dailyDayTypes,
              [safeTodayKey]: {
                ...currentDayState,
                dayType: 'training',
                workoutCompleted: true,
                completedVariantName: cleanName,
              },
            },
          };
        });
        return;
      }

      if (!firebaseUser) return;
      const uid = firebaseUser.uid;
      const docRef = doc(db, 'users', uid, 'dailyDayTypes', safeTodayKey);
      const path = `users/${uid}/dailyDayTypes/${safeTodayKey}`;
      try {
        await ensureUserProfileDoc();
        const existing = await getDoc(docRef);
        if (existing.exists()) {
          await setDoc(
            docRef,
            stripUndefinedDeep({
              dayType: 'training',
              workoutCompleted: true,
              completedVariantName: cleanName,
              updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        } else {
          await setDoc(
            docRef,
            stripUndefinedDeep({
              userId: uid,
              dateKey: safeTodayKey,
              dayType: 'training',
              workoutCompleted: true,
              completedVariantName: cleanName,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [ensureUserProfileDoc, firebaseUser, isDemoMode, todayKey]
  );

  // Automatic weekly Autopilot recalculation when 7+ days of data elapsed
  const weeklyAutopilotCheckedRef = useRef<string | null>(null);
  useEffect(() => {
    if (dataLoading || !activeProfile) return;
    if (!shouldRunWeeklyAutopilotRecalc(activeProfile, todayKey)) return;

    const guardKey = `${activeProfile.userId}:${todayKey}`;
    if (weeklyAutopilotCheckedRef.current === guardKey) return;
    weeklyAutopilotCheckedRef.current = guardKey;

    const plan = calculateScienceBackedMacros({
      profile: activeProfile,
      dailyStepsByDate: activeDailyStepsByDate,
      weightLogs: activeWeightLogs,
      todayKey,
    });
    const autopilotState = buildAutopilotState({
      todayKey,
      trigger: 'weekly',
      notePl: `Autopilot: tygodniowe przeliczenie makro na podstawie trendu wagi i średniej ${plan.avgSteps7d.toLocaleString('pl-PL')} kroków/d.`,
      plan,
    });

    void applyAutopilotSyncResult({
      trainingMacros: plan.trainingMacros,
      restMacros: plan.restMacros,
      autopilotState,
      enableAutopilot: true,
    }).catch(() => {
      // Błąd tygodniowej auto-synchronizacji w tle jest już zalogowany przez handleFirestoreError.
    });
  }, [
    activeDailyStepsByDate,
    activeProfile,
    activeWeightLogs,
    applyAutopilotSyncResult,
    dataLoading,
    todayKey,
  ]);

  return {
    authReady,
    firebaseUser,
    isVerifiedFirebaseUser,
    isDemoMode,
    isAuthenticated: isDemoMode || isVerifiedFirebaseUser,
    needsEmailVerification: Boolean(!isDemoMode && firebaseUser && !firebaseUser.emailVerified),
    dataLoading,
    todayKey,
    yesterdayKey,
    profile: activeProfile,
    workoutPlan: activePlan,
    workoutPlans: activeWorkoutPlans,
    workoutPlansLoaded: isDemoMode ? true : workoutPlansLoaded,
    activePlanId,
    meals: activeMeals,
    todayMeals,
    yesterdayMeals,
    sleepLogs: activeSleepLogs,
    latestSleep,
    adaptations: activeAdaptations,
    todayAdaptation,
    dailyStepsByDate: activeDailyStepsByDate,
    dailyDayTypesByDate: activeDailyDayTypesByDate,
    dailyCalorieAdjustmentsByDate: activeCalorieAdjustmentsByDate,
    todayCalorieAdjustment,
    todaySteps,
    todayHydration,
    todayDayType,
    customExercises: activeCustomExercises,
    customQuickProducts: activeCustomQuickProducts,
    favoriteMeals: activeFavoriteMeals,
    chatMessages: activeChatMessages,
    exerciseStats: activeExerciseStats,
    weightLogs: activeWeightLogs,
    exerciseNotes: activeExerciseNotes,
    trainingCalendar: activeTrainingCalendar,
    hasExplicitTodayDayType: isDemoMode ? false : hasExplicitTodayDayType,
    saveAutoScheduleConfig,
    setCalendarDayOverride,
    markFreestyleWorkoutCompleted,
    loginWithEmail,
    registerWithEmail,
    loginWithGoogle,
    resendVerificationEmail,
    refreshVerificationStatus,
    logout,
    enterDemoMode,
    updateProfileGoals,
    updateNeonTheme,
    activateDeloadMode,
    deactivateDeloadMode,
    toggleAutopilotMode,
    applyAutopilotSyncResult,
    applyAutopilotWorkoutAdjustment,
    toggleIncludeStepsInBudget,
    setTodaySteps,
    addTodaySteps,
    addTodayWater,
    addTodayCaffeine,
    toggleTodaySupplement,
    setActiveDayIndex,
    setTodayDayType,
    completeWorkoutAndAdvanceQueue,
    addMeal,
    deleteMeal,
    restoreMeal,
    toggleFavoriteMeal,
    deleteFavoriteMeal,
    relogFavoriteMeal,
    copyYesterdayMeals,
    logTodayWeight,
    saveExerciseNote,
    applySurplusSpread,
    resetCalorieAdjustments,
    saveWorkoutPlan,
    selectActiveWorkoutPlan,
    createWorkoutPlan,
    updateWorkoutPlan,
    duplicateWorkoutPlan,
    deleteWorkoutPlan,
    restoreWorkoutPlan,
    saveTodayAdaptation,
    updateAdaptationStatus,
    addSleepLog,
    deleteSleepLog,
    addCustomExercise,
    deleteCustomExercise,
    addCustomQuickProduct,
    deleteCustomQuickProduct,
    addChatMessage,
    clearChatHistory,
    logExerciseSet,
    restoreExerciseStat,
  };
}
