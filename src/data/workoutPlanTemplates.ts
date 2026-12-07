import {
  MUSCLE_GROUP_EMOJIS,
  MUSCLE_GROUP_ORDER,
  type MuscleGroup,
  type WorkoutDay,
  type WorkoutExercise,
  type WorkoutPlan,
} from '../types/app';
import { classifyExercise } from '../utils/exerciseClassifier';
import { makeSafeId } from '../utils/workout';

export interface WorkoutPlanTemplate {
  id: string;
  title: string;
  categoryLabel: string;
  levelLabel: string;
  equipmentLabel: string;
  description: string;
  notes: string;
  days: WorkoutDay[];
}

export interface WorkoutPlanSummary {
  daysCount: number;
  totalExercises: number;
  totalSets: number;
  muscleGroups: MuscleGroup[];
  muscleEmojis: string[];
}

function makeEx(
  id: string,
  name: string,
  muscleGroup: MuscleGroup,
  sets: number,
  reps: string,
  weightKg: number,
  restSec: number,
  cue: string
): WorkoutExercise {
  return {
    id,
    name,
    muscleGroup,
    sets,
    reps,
    weightKg,
    restSec,
    cue,
  };
}

export const WORKOUT_PLAN_TEMPLATES: WorkoutPlanTemplate[] = [
  {
    id: 'tpl_fbw_3d',
    title: 'FBW (3 dni)',
    categoryLabel: 'Całe ciało',
    levelLabel: 'Dla każdego',
    equipmentLabel: 'Siłownia',
    description:
      'Zrównoważony plan Full Body Workout na 3 treningi w tygodniu. Każda sesja angażuje całe ciało z naciskiem na ćwiczenia wielostawowe i stopniową progresję.',
    notes: 'Rotacja A / B / C z minimum 1 dniem przerwy między sesjami. Zostawiaj 1–2 powtórzenia w zapasie (RIR 1–2).',
    days: [
      {
        id: 'tpl_fbw_a',
        name: 'Dzień A: FBW Siła i Baza',
        focus: 'Przysiad, wyciskanie płaskie, wiosłowanie i barki',
        exercises: [
          makeEx('fbwa_1', 'Przysiad ze sztangą na plecach', 'nogi', 4, '6-8', 70, 150, 'Zejdź poniżej kąta prostego, utrzymaj napięty brzuch i stabilne stopy.'),
          makeEx('fbwa_2', 'Wyciskanie sztangi na ławce poziomej', 'klatka', 4, '6-8', 65, 150, 'Ściągnij łopatki, kontroluj fazę opuszczania i wyciskaj dynamicznie.'),
          makeEx('fbwa_3', 'Wiosłowanie sztangą w opadzie tułowia', 'plecy', 4, '8-10', 55, 120, 'Prowadź łokcie blisko tułowia i przytrzymaj spięcie pleców przez sekundę.'),
          makeEx('fbwa_4', 'Wznosy hantli bokiem stojąc', 'barki', 3, '12-15', 10, 60, 'Prowadź ruch łokciem lekko przed linią tułowia bez bujania.'),
          makeEx('fbwa_5', 'Uginanie ramion ze sztangą łamaną', 'biceps', 3, '10-12', 25, 60, 'Łokcie nieruchomo przy żebrach, pełna kontrola w dół.'),
          makeEx('fbwa_6', 'Allachy (spięcia brzucha z liną wyciągu)', 'brzuch', 3, '12-15', 30, 60, 'Zablokuj biodra i zaokrąglaj górną część pleców z wydechem.'),
        ],
      },
      {
        id: 'tpl_fbw_b',
        name: 'Dzień B: FBW Tylna Taśma i Góra',
        focus: 'Rumuński martwy ciąg, skos hantlami, drążek i tył barku',
        exercises: [
          makeEx('fbwb_1', 'Rumuński martwy ciąg ze sztangą (RDL)', 'nogi', 4, '8-10', 70, 150, 'Cofaj biodra przy prostych plecach do wyraźnego rozciągnięcia dwugłowych.'),
          makeEx('fbwb_2', 'Wyciskanie hantli na ławce skośnej dodatniej', 'klatka', 4, '8-10', 24, 120, 'Ławka pod kątem 30°, pełne rozciągnięcie góry klatki na dole.'),
          makeEx('fbwb_3', 'Ściąganie drążka wyciągu górnego szeroko', 'plecy', 4, '8-12', 50, 90, 'Inicjuj ruch opuszczeniem łopatek i ciągnij drążek do obojczyka.'),
          makeEx('fbwb_4', 'Wyciskanie żołnierskie (OHP) sztangą', 'barki', 3, '8-10', 40, 120, 'Napnij pośladki i brzuch, wyciskaj sztangę pionowo nad głowę.'),
          makeEx('fbwb_5', 'Prostowanie ramion na wyciągu górnym z liną', 'triceps', 3, '10-12', 25, 60, 'Rozsuń końce liny na dole i utrzymaj łokcie blisko tułowia.'),
          makeEx('fbwb_6', 'Face pull na wyciągu górnym', 'barki', 3, '15-20', 20, 60, 'Ciągnij linę w stronę czoła z mocną rotacją zewnętrzną na tył barku.'),
        ],
      },
      {
        id: 'tpl_fbw_c',
        name: 'Dzień C: FBW Hipertrofia i Asymetria',
        focus: 'Wykroki, dipy, wiosłowanie jednorącz i brzuch',
        exercises: [
          makeEx('fbwc_1', 'Przysiad bułgarski z hantlami', 'nogi', 3, '8-10', 16, 120, 'Lekkie pochylenie tułowia, kontroluj kolano nad stopą wykroczną.'),
          makeEx('fbwc_2', 'Rozpiętki na maszynie (Butterfly)', 'klatka', 3, '12-15', 45, 75, 'Otwórz klatkę w pełnym zakresie i mocno dopnij środek klatki.'),
          makeEx('fbwc_3', 'Wiosłowanie hantlem w oparciu o ławkę', 'plecy', 3, '10-12', 24, 90, 'Ciągnij hantel po łuku w stronę biodra, mocno pracując najszerszym.'),
          makeEx('fbwc_4', 'Odwrotne rozpiętki na maszynie (tył barku)', 'barki', 3, '15-20', 30, 60, 'Prowadź ramiona szeroko z lekkim zgięciem w łokciach bez szarpania.'),
          makeEx('fbwc_5', 'Uginanie młotkowe z hantlami', 'biceps', 3, '10-12', 14, 60, 'Chwyt neutralny, stabilny tułów i pełna kontrola fazy negatywnej.'),
          makeEx('fbwc_6', 'Unoszenie nóg w zwisie na drążku', 'brzuch', 3, '10-15', 0, 60, 'Podwijaj miednicę w górze, unikaj bujania ciałem.'),
        ],
      },
    ],
  },
  {
    id: 'tpl_upper_lower',
    title: 'Góra / Dół (Upper/Lower)',
    categoryLabel: 'Podział góra/dół',
    levelLabel: 'Średniozaawansowany',
    equipmentLabel: 'Siłownia',
    description:
      'Klasyczny 4-dniowy system z optymalną częstotliwością trenowania każdej partii 2 razy w tygodniu. Świetny balans między siłą a hipertrofią.',
    notes: 'Układ tygodniowy np. Poniedziałek (Góra A), Wtorek (Dół A), Czwartek (Góra B), Piątek (Dół B).',
    days: [
      {
        id: 'tpl_ul_1',
        name: 'Góra A (Siła)',
        focus: 'Klatka, plecy, barki i ramiona w cięższym zakresie',
        exercises: [
          makeEx('ula_1', 'Wyciskanie sztangi na ławce poziomej', 'klatka', 4, '5-8', 75, 150, 'Mocny mostek, pełna kontrola opuszczania do klatki.'),
          makeEx('ula_2', 'Wiosłowanie sztangą w opadzie tułowia', 'plecy', 4, '6-8', 65, 120, 'Stabilny tułów, ciągnij sztangę w stronę dolnego brzucha.'),
          makeEx('ula_3', 'Wyciskanie hantli na ławce skośnej dodatniej', 'klatka', 3, '8-10', 26, 90, 'Kąt 30°, łokcie pod kątem ~45° względem tułowia.'),
          makeEx('ula_4', 'Podciąganie na drążku nachwytem', 'plecy', 3, '6-10', 0, 120, 'Pełny wyprost na dole, broda nad drążek z mocną pracą łopatek.'),
          makeEx('ula_5', 'Wznosy hantli bokiem stojąc', 'barki', 4, '12-15', 10, 60, 'Stałe napięcie boku barku bez unoszenia kapturów.'),
          makeEx('ula_6', 'Wyciskanie francuskie sztangą łamaną', 'triceps', 3, '10-12', 27.5, 75, 'Opuszczaj sztangę za czoło z łokciami skierowanymi w sufit.'),
        ],
      },
      {
        id: 'tpl_ul_2',
        name: 'Dół A (Czworogłowe i Brzuch)',
        focus: 'Przysiad, wypychanie, dwugłowe, łydki i brzuch',
        exercises: [
          makeEx('uld1_1', 'Przysiad ze sztangą na plecach', 'nogi', 4, '6-8', 80, 180, 'Kontrolowane zejście i dynamiczne wyjście z dołu.'),
          makeEx('uld1_2', 'Rumuński martwy ciąg z hantlami', 'nogi', 3, '8-10', 26, 120, 'Utrzymuj hantle blisko ud, mocne rozciągnięcie tyłu uda.'),
          makeEx('uld1_3', 'Wypychanie nóg na suwnicy (Leg Press)', 'nogi', 3, '10-12', 140, 120, 'Nie odrywaj odcinka lędźwiowego od oparcia.'),
          makeEx('uld1_4', 'Uginanie nóg leżąc na maszynie', 'nogi', 3, '12-15', 40, 75, 'Dociśnij biodra do ławki i zatrzymaj spięcie na górze.'),
          makeEx('uld1_5', 'Wspięcia na palce stojąc na maszynie', 'nogi', 4, '12-15', 50, 60, 'Pauza 1 sekunda w rozciągnięciu na dole i pełne wspięcie.'),
          makeEx('uld1_6', 'Allachy (spięcia brzucha z liną wyciągu)', 'brzuch', 3, '12-15', 32.5, 60, 'Skup się na zbliżaniu żeber do miednicy.'),
        ],
      },
      {
        id: 'tpl_ul_3',
        name: 'Góra B (Hipertrofia)',
        focus: 'Barki, tył barku, objętość pleców, klatki i bicepsa',
        exercises: [
          makeEx('ulb_1', 'Wyciskanie żołnierskie (OHP) hantlami siedząc', 'barki', 4, '8-10', 22, 120, 'Stabilne oparcie, prowadź łokcie lekko przed linią barków.'),
          makeEx('ulb_2', 'Przyciąganie uchwytu wyciągu dolnego do brzucha', 'plecy', 4, '10-12', 55, 90, 'Długa praca łopatki i mocne spięcie środka pleców.'),
          makeEx('ulb_3', 'Rozpiętki na bramie z wyciągu górnego', 'klatka', 3, '12-15', 15, 75, 'Stałe napięcie i przytrzymanie dłoni razem przez sekundę.'),
          makeEx('ulb_4', 'Face pull na wyciągu górnym', 'barki', 4, '15-20', 22.5, 60, 'Priorytet na tył barku i rotatory zewnętrzne.'),
          makeEx('ulb_5', 'Uginanie ramion z hantlami na ławce skośnej', 'biceps', 3, '10-12', 12, 60, 'Pełne rozciągnięcie długiej głowy bicepsa na dole ruchu.'),
          makeEx('ulb_6', 'Szrugsy z hantlami', 'kaptury', 3, '12-15', 28, 60, 'Unieś barki pionowo w górę z sekundową pauzą u szczytu.'),
        ],
      },
      {
        id: 'tpl_ul_4',
        name: 'Dół B (Pośladki i Dwugłowe)',
        focus: 'Martwy ciąg, bułgary, wyprosty i stabilizacja core',
        exercises: [
          makeEx('uld2_1', 'Rumuński martwy ciąg ze sztangą (RDL)', 'nogi', 4, '6-8', 85, 150, 'Prowadź gryf po udach i napnij pośladki przy wyproście.'),
          makeEx('uld2_2', 'Przysiad bułgarski z hantlami', 'nogi', 3, '8-10', 18, 120, 'Głęboki zakres ruchu, pełna kontrola równowagi.'),
          makeEx('uld2_3', 'Wyprosty nóg siedząc na maszynie', 'nogi', 3, '12-15', 55, 75, 'Kontroluj opuszczanie przez 2–3 sekundy.'),
          makeEx('uld2_4', 'Hip thrust ze sztangą', 'nogi', 3, '8-12', 80, 120, 'Podwiń miednicę u góry i przytrzymaj mocne spięcie pośladków.'),
          makeEx('uld2_5', 'Deska (Plank) z obciążeniem lub klasyczna', 'brzuch', 3, '45-60s', 0, 60, 'Napnij brzuch, pośladki i utrzymuj kręgosłup w neutralnej linii.'),
        ],
      },
    ],
  },
  {
    id: 'tpl_ppl',
    title: 'Push / Pull / Legs',
    categoryLabel: 'Split 3-dniowy',
    levelLabel: 'Średniozaawansowany',
    equipmentLabel: 'Siłownia',
    description:
      'Podział na ruchy pchające (Push), przyciągające (Pull) oraz nogi z brzuchem (Legs). Przejrzysta regeneracja i duża objętość na każdą grupę.',
    notes: 'Możesz wykonywać 3 razy w tygodniu albo w ciągłej rotacji 3 dni treningu / 1 dzień przerwy.',
    days: [
      {
        id: 'tpl_ppl_push',
        name: 'Push: Klatka, Barki, Triceps',
        focus: 'Wszystkie ruchy wyciskające, bok barku i triceps',
        exercises: [
          makeEx('ppl_p1', 'Wyciskanie sztangi na ławce poziomej', 'klatka', 4, '6-8', 75, 150, 'Solidny tor sztangi, pełna kontrola fazy ekscentrycznej.'),
          makeEx('ppl_p2', 'Wyciskanie hantli na ławce skośnej dodatniej', 'klatka', 3, '8-10', 26, 120, 'Akcent na górę klatki piersiowej, kąt 30°.'),
          makeEx('ppl_p3', 'Wyciskanie żołnierskie (OHP) sztangą', 'barki', 3, '8-10', 42.5, 120, 'Stabilny brzuch, płynny ruch pionowy nad głowę.'),
          makeEx('ppl_p4', 'Rozpiętki na maszynie (Butterfly)', 'klatka', 3, '12-15', 45, 75, 'Mocne spięcie klatki bez wypychania barków do przodu.'),
          makeEx('ppl_p5', 'Wznosy hantli bokiem stojąc', 'barki', 4, '12-15', 10, 60, 'Kontrolowane unoszenie w płaszczyźnie łopatki.'),
          makeEx('ppl_p6', 'Prostowanie ramion na wyciągu górnym z liną', 'triceps', 3, '10-12', 25, 60, 'Pełny wyprost i pauza w dolnej pozycji.'),
        ],
      },
      {
        id: 'tpl_ppl_pull',
        name: 'Pull: Plecy, Tył Barku, Biceps',
        focus: 'Przyciąganie pionowe i poziome, tył barku, kaptury i biceps',
        exercises: [
          makeEx('ppl_u1', 'Podciąganie na drążku nachwytem', 'plecy', 4, '6-10', 0, 120, 'Ściągaj łokcie w dół do bioder, pełny zakres ruchu.'),
          makeEx('ppl_u2', 'Wiosłowanie sztangą w opadzie tułowia', 'plecy', 4, '8-10', 65, 120, 'Neutralne plecy, dynamiczne przyciągnięcie do pasa.'),
          makeEx('ppl_u3', 'Przyciąganie uchwytu wyciągu dolnego wąsko', 'plecy', 3, '10-12', 55, 90, 'Rozciągnij najszerszy i mocno ściśnij łopatki na końcu.'),
          makeEx('ppl_u4', 'Odwrotne rozpiętki na maszynie (tył barku)', 'barki', 4, '15-20', 30, 60, 'Izolowana praca tylnego aktonu barków bez bujania.'),
          makeEx('ppl_u5', 'Szrugsy z hantlami', 'kaptury', 3, '12-15', 28, 60, 'Pionowe unoszenie barków z krótką pauzą u góry.'),
          makeEx('ppl_u6', 'Uginanie ramion ze sztangą łamaną', 'biceps', 3, '10-12', 27.5, 60, 'Powolne opuszczanie przez 2 sekundy i mocne dopięcie.'),
        ],
      },
      {
        id: 'tpl_ppl_legs',
        name: 'Legs: Nogi i Brzuch',
        focus: 'Czworogłowe, dwugłowe, pośladki, łydki i core',
        exercises: [
          makeEx('ppl_l1', 'Przysiad ze sztangą na plecach', 'nogi', 4, '6-8', 80, 180, 'Stabilna pozycja tułowia, równomierny nacisk na stopy.'),
          makeEx('ppl_l2', 'Rumuński martwy ciąg ze sztangą (RDL)', 'nogi', 4, '8-10', 80, 150, 'Utrzymuj sztangę przy nogach i napinaj dwugłowe.'),
          makeEx('ppl_l3', 'Wypychanie nóg na suwnicy (Leg Press)', 'nogi', 3, '10-12', 140, 120, 'Pełna głębokość bez odrywania pośladków od siedziska.'),
          makeEx('ppl_l4', 'Uginanie nóg siedząc na maszynie', 'nogi', 3, '12-15', 45, 75, 'Mocne spięcie tyłu uda i powolny powrót.'),
          makeEx('ppl_l5', 'Wspięcia na palce stojąc', 'nogi', 4, '12-15', 50, 60, 'Pełne rozciągnięcie ścięgna Achillesa na dole.'),
          makeEx('ppl_l6', 'Unoszenie nóg w zwisie na drążku', 'brzuch', 3, '10-15', 0, 60, 'Kontrolowane podwijanie miednicy w górze.'),
        ],
      },
    ],
  },
  {
    id: 'tpl_home_db_cali',
    title: 'Trening Domowy (hantle / kalistenika)',
    categoryLabel: 'W domu',
    levelLabel: 'Początkujący / Średni',
    equipmentLabel: 'Hantle i masa ciała',
    description:
      'Kompletny plan do wykonania w domu przy użyciu pary regulowanych hantli i własnej masy ciała. Zero maszyn, maksymalny efekt.',
    notes: 'Jeśli nie masz drążka w domu, zamień zwis lub podciąganie na dodatkowe wiosłowanie hantlami w opadzie.',
    days: [
      {
        id: 'tpl_home_a',
        name: 'Dom A: Całe ciało (Hantle + Pompki)',
        focus: 'Klatka, plecy, nogi, barki i brzuch w warunkach domowych',
        exercises: [
          makeEx('hm_a1', 'Przysiad kielichowy z hantlem (Goblet Squat)', 'nogi', 4, '10-12', 20, 90, 'Trzymaj hantel przy klatce, schodź głęboko z prostymi plecami.'),
          makeEx('hm_a2', 'Pompki klasyczne (lub z nogami wyżej)', 'klatka', 4, '10-15', 0, 90, 'Ciało w jednej linii, klatka blisko podłogi w dolnej fazie.'),
          makeEx('hm_a3', 'Wiosłowanie hantlem w oparciu o krzesło/ławkę', 'plecy', 4, '10-12', 18, 90, 'Ciągnij hantel w kierunku biodra bez skręcania tułowia.'),
          makeEx('hm_a4', 'Wyciskanie hantli nad głowę stojąc', 'barki', 3, '10-12', 14, 90, 'Napnij brzuch i nie przeprostowuj odcinka lędźwiowego.'),
          makeEx('hm_a5', 'Unoszenie hantli w opadzie tułowia (tył barku)', 'barki', 3, '15-20', 6, 60, 'Lekko ugięte łokcie, skupienie wyłącznie na tylnym aktonie barku.'),
          makeEx('hm_a6', 'Deska (Plank)', 'brzuch', 3, '45-60s', 0, 60, 'Mocno dociśnij łokcie do maty i napnij cały gorset mięśniowy.'),
        ],
      },
      {
        id: 'tpl_home_b',
        name: 'Dom B: Tylna taśma i Ramiona',
        focus: 'Dwugłowe, pośladki, plecy, biceps i triceps hantlami',
        exercises: [
          makeEx('hm_b1', 'Rumuński martwy ciąg z hantlami', 'nogi', 4, '10-12', 20, 90, 'Prowadź hantle blisko nóg, zatrzymaj ruch na pełnym rozciągnięciu.'),
          makeEx('hm_b2', 'Wyciskanie hantli leżąc na podłodze (Floor Press)', 'klatka', 4, '10-12', 20, 90, 'Pauza gdy tricepsy dotkną podłogi i mocne wyciśnięcie w górę.'),
          makeEx('hm_b3', 'Wiosłowanie oburącz hantlami w opadzie', 'plecy', 4, '10-12', 16, 90, 'Proste plecy, przytrzymaj łopatki złączone u góry.'),
          makeEx('hm_b4', 'Wznosy hantli bokiem stojąc', 'barki', 3, '12-15', 8, 60, 'Kontrolowane tempo, brak zamachu biodrami.'),
          makeEx('hm_b5', 'Uginanie młotkowe z hantlami', 'biceps', 3, '12-15', 12, 60, 'Chwyt neutralny, łokcie nieruchomo przy ciele.'),
          makeEx('hm_b6', 'Wyciskanie francuskie hantlem oburącz za głową', 'triceps', 3, '12-15', 16, 60, 'Utrzymuj łokcie blisko głowy, pełne rozciągnięcie tricepsa.'),
        ],
      },
      {
        id: 'tpl_home_c',
        name: 'Dom C: Kalistenika + Wykroki + Core',
        focus: 'Nogi jednonóż, pompki diamentowe, brzuch i kondycja',
        exercises: [
          makeEx('hm_c1', 'Przysiad bułgarski z hantlami', 'nogi', 3, '10-12', 12, 90, 'Stopa tylna na kanapie lub krześle, płynne zejście w dół.'),
          makeEx('hm_c2', 'Pompki diamentowe (wąskie)', 'triceps', 3, '8-12', 0, 90, 'Łokcie prowadzone blisko tułowia, mocna praca tricepsa i klatki.'),
          makeEx('hm_c3', 'Rozpiętki z hantlami na podłodze', 'klatka', 3, '12-15', 12, 75, 'Kontroluj zakres ruchu i dopinaj klatkę u góry.'),
          makeEx('hm_c4', 'Mostek biodrowy jednonóż (Glute Bridge)', 'nogi', 3, '12-15', 0, 60, 'Mocne spięcie pośladka w górnej pozycji przez 1 sekundę.'),
          makeEx('hm_c5', 'Rowerek na brzuch (Bicycle Crunches)', 'brzuch', 3, '20-24', 0, 45, 'Powolna rotacja tułowia bez ciągnięcia za szyję.'),
          makeEx('hm_c6', 'Pajacyki lub skakanka (finisher kondycyjny)', 'kardio', 4, '60s', 0, 45, 'Równe tempo oddechowe i lekkie lądowanie na śródstopiu.'),
        ],
      },
    ],
  },
  {
    id: 'tpl_cardio_abs',
    title: 'Kardio + Brzuch',
    categoryLabel: 'Spalanie i Core',
    levelLabel: 'Dla każdego',
    equipmentLabel: 'Siłownia lub dom',
    description:
      'Skuteczny plan na poprawę wydolności, spalenie dodatkowych kalorii i wzmocnienie mięśni brzucha oraz stabilizacji centralnej.',
    notes: 'Utrzymuj tętno w strefie 2 podczas kardio ciągłego (rozmowa pełnymi zdaniami możliwa) lub 80–85% HRmax w interwałach.',
    days: [
      {
        id: 'tpl_ca_1',
        name: 'Dzień 1: Interwały + Brzuch Siłowy',
        focus: 'Bieżnia / ergometr interwałowo + mocny blok brzucha',
        exercises: [
          makeEx('ca_1', 'Marsz pod górę na bieżni (Incline Walk)', 'kardio', 1, '20 min', 0, 60, 'Nachylenie 8–12%, prędkość 4.5–5.5 km/h bez trzymania poręczy.'),
          makeEx('ca_2', 'Interwały na rowerku stacjonarnym (30s / 60s)', 'kardio', 8, '30s', 0, 60, '30 sekund szybkiej jazdy z oporem, 60 sekund spokojnego kręcenia.'),
          makeEx('ca_3', 'Allachy (spięcia brzucha z liną wyciągu)', 'brzuch', 4, '12-15', 30, 60, 'Mocny wydech przy spięciu i pełna kontrola powrotu.'),
          makeEx('ca_4', 'Unoszenie nóg w zwisie lub podporze', 'brzuch', 3, '12-15', 0, 60, 'Podwijaj miednicę w górze, nie kołysz tułowiem.'),
          makeEx('ca_5', 'Deska boczna (Side Plank) na stronę', 'brzuch', 3, '35-45s', 0, 45, 'Biodra wysoko w jednej linii z barkami i stopami.'),
        ],
      },
      {
        id: 'tpl_ca_2',
        name: 'Dzień 2: Kardio Strefa 2 + Core Stabilizacja',
        focus: 'Dłuższe spalanie tlenowe na orbitreku/ergometrze + mięśnie głębokie',
        exercises: [
          makeEx('ca_6', 'Orbitrek lub ergometr wioślarski (Strefa 2)', 'kardio', 1, '30 min', 0, 60, 'Równe tempo tlenowe, stały rytm oddechu.'),
          makeEx('ca_7', 'Martwy robak (Dead Bug)', 'brzuch', 3, '16-20', 0, 45, 'Dociśnij lędźwia do maty podczas prostowania przeciwległej ręki i nogi.'),
          makeEx('ca_8', 'Spięcia brzucha z kółkiem (Ab Wheel Rollout)', 'brzuch', 3, '8-12', 0, 60, 'Podwinięta miednica i kontrola zakresu bez zapadania w plecach.'),
          makeEx('ca_9', 'Pallof Press na wyciągu lub z gumą', 'brzuch', 3, '12-15', 15, 45, 'Antyrotacja — utrzymaj idealnie nieruchomy tułów przy wyproście ramion.'),
          makeEx('ca_10', 'Skakanka (luźny rytm)', 'kardio', 5, '60s', 0, 45, 'Niskie podskoki i miękkie lądowanie na śródstopiu.'),
        ],
      },
    ],
  },
  {
    id: 'tpl_upper_priority',
    title: 'Priorytet Góra Ciała',
    categoryLabel: 'Sylwetka V-Taper',
    levelLabel: 'Średniozaawansowany',
    equipmentLabel: 'Siłownia',
    description:
      'Plan skupiony na rozbudowie szerokości pleców, pełnych barków (przód, bok i tył), klatki piersiowej, ramion, kapturów i przedramion.',
    notes: 'Świetny wariant rotacyjny A / B / C, gdy Twoim priorytetem jest górna część sylwetki i wyraziste detale.',
    days: [
      {
        id: 'tpl_up_a',
        name: 'Góra A: Klatka, Plecy i Kaptury',
        focus: 'Grubość klatki, szerokość pleców oraz blok na kaptury',
        exercises: [
          makeEx('upa_1', 'Wyciskanie hantli na ławce skośnej dodatniej', 'klatka', 4, '8-10', 28, 120, 'Kąt 30°, głębokie rozciągnięcie góry klatki i mocna góra.'),
          makeEx('upa_2', 'Ściąganie drążka wyciągu górnego szeroko', 'plecy', 4, '8-12', 55, 90, 'Ciągnij łokcie w dół do żeber bez odchylania pleców.'),
          makeEx('upa_3', 'Rozpiętki na maszynie (Butterfly)', 'klatka', 3, '12-15', 50, 75, 'Sekundowa pauza przy złączeniu ramion.'),
          makeEx('upa_4', 'Wznosy hantli bokiem stojąc', 'barki', 4, '12-15', 12, 60, 'Prowadź łokieć w bok, utrzymaj barki nisko.'),
          makeEx('upa_5', 'Szrugsy ze sztangą', 'kaptury', 4, '12-15', 85, 75, 'Pionowy ruch w górę i pełna kontrola w dół.'),
          makeEx('upa_6', 'Prostowanie ramion na wyciągu górnym z liną', 'triceps', 3, '10-12', 27.5, 60, 'Rozsuń linę na dole dla maksymalnego spięcia tricepsa.'),
        ],
      },
      {
        id: 'tpl_up_b',
        name: 'Góra B: Plecy, Ramiona i Przedramię',
        focus: 'Gęstość pleców, biceps, chwyt i przedramiona',
        exercises: [
          makeEx('upb_1', 'Wiosłowanie sztangą w opadzie tułowia', 'plecy', 4, '8-10', 70, 120, 'Dynamiczne przyciągnięcie do pasa, kontrolowane opuszczenie.'),
          makeEx('upb_2', 'Wyciskanie na maszynie (Chest Press)', 'klatka', 3, '8-12', 65, 90, 'Stabilna pozycja łopatek, pełny wyprost bez blokowania łokci.'),
          makeEx('upb_3', 'Przyciąganie uchwytu wyciągu dolnego do brzucha', 'plecy', 3, '10-12', 55, 90, 'Skupienie na ściągnięciu łopatek i dolnej części najszerszego.'),
          makeEx('upb_4', 'Uginanie ramion ze sztangą łamaną', 'biceps', 4, '8-12', 30, 60, 'Nieruchome łokcie i płynna faza opuszczania.'),
          makeEx('upb_5', 'Uginanie młotkowe z hantlami', 'biceps', 3, '10-12', 16, 60, 'Mocna praca bicepsa i mięśnia ramienno-promieniowego.'),
          makeEx('upb_6', 'Uginanie nadgarstków ze sztangą podchwytem', 'przedramie', 3, '15-20', 25, 60, 'Oprzyj przedramiona na ławce i pracuj w pełnym zakresie.'),
        ],
      },
      {
        id: 'tpl_up_c',
        name: 'Góra C: Barki 3D, Tył Barku i Brzuch',
        focus: 'Wszystkie trzy aktony barków, triceps, biceps i brzuch',
        exercises: [
          makeEx('upc_1', 'Wyciskanie żołnierskie (OHP) hantlami siedząc', 'barki', 4, '8-10', 22, 120, 'Pełen zakres ruchu bez nadmiernego przeprostu w plecach.'),
          makeEx('upc_2', 'Odwrotne rozpiętki na maszynie (tył barku)', 'barki', 4, '15-20', 35, 60, 'Czysta praca tylnego aktonu barków — bez ściągania łopatek na siłę.'),
          makeEx('upc_3', 'Face pull na wyciągu górnym', 'barki', 3, '15-20', 22.5, 60, 'Rotacja zewnętrzna na końcu ruchu dla zdrowia i kształtu barków.'),
          makeEx('upc_4', 'Pompki na poręczach (dipy pod klatkę)', 'klatka', 3, '8-12', 0, 120, 'Lekkie pochylenie tułowia w przód dla mocniejszego zaangażowania klatki.'),
          makeEx('upc_5', 'Wyciskanie francuskie sztangą łamaną', 'triceps', 3, '10-12', 27.5, 75, 'Pełne rozciągnięcie długiej głowy tricepsa za głową.'),
          makeEx('upc_6', 'Allachy (spięcia brzucha z liną wyciągu)', 'brzuch', 3, '12-15', 32.5, 60, 'Kontrolowane zwijanie tułowia z mocnym wydechem.'),
        ],
      },
    ],
  },
];

export function instantiateTemplateAsDraft(
  template: WorkoutPlanTemplate
): Pick<WorkoutPlan, 'name' | 'notes' | 'days'> {
  return {
    name: template.title,
    notes: template.notes,
    days: template.days.map((day, dIdx) => ({
      id: makeSafeId(`day_${dIdx}`),
      name: day.name,
      focus: day.focus,
      exercises: day.exercises.map((ex, eIdx) => ({
        ...ex,
        id: makeSafeId(`ex_${dIdx}_${eIdx}`),
        muscleGroup: classifyExercise(ex.name, ex.muscleGroup).primary,
        ...(ex.backupExercises
          ? {
              backupExercises: ex.backupExercises.map((b, bIdx) => ({
                ...b,
                id: makeSafeId(`bkp_${dIdx}_${eIdx}_${bIdx}`),
              })),
            }
          : {}),
      })),
    })),
  };
}

export function createBlankWorkoutPlanDraft(): Pick<WorkoutPlan, 'name' | 'notes' | 'days'> {
  return {
    name: 'Mój nowy plan',
    notes: '',
    days: [
      {
        id: makeSafeId('day'),
        name: 'Dzień 1',
        focus: 'Trening siłowy',
        exercises: [
          {
            id: makeSafeId('ex'),
            name: 'Wyciskanie hantli na ławce skośnej dodatniej',
            muscleGroup: 'klatka',
            cue: 'Ustaw ławkę pod kątem 30°, kontroluj fazę opuszczania.',
            sets: 3,
            reps: '8-12',
            weightKg: 20,
            restSec: 90,
          },
        ],
      },
    ],
  };
}

export function cloneWorkoutPlanForDuplication(
  source: Pick<WorkoutPlan, 'name' | 'notes' | 'days'>
): Pick<WorkoutPlan, 'name' | 'notes' | 'days'> {
  const baseName = String(source.name || 'Mój plan').trim();
  const suffix = ' (Kopia)';
  const maxBaseLen = Math.max(1, 100 - suffix.length);
  const nextName = `${baseName.slice(0, maxBaseLen)}${suffix}`;

  return {
    name: nextName,
    notes: String(source.notes || '').slice(0, 600),
    days: (source.days || []).map((day, dIdx) => ({
      id: makeSafeId(`dup_day_${dIdx}`),
      name: day.name,
      focus: day.focus,
      exercises: (day.exercises || []).map((ex, eIdx) => ({
        ...ex,
        id: makeSafeId(`dup_ex_${dIdx}_${eIdx}`),
        ...(ex.backupExercises && ex.backupExercises.length > 0
          ? {
              backupExercises: ex.backupExercises.map((b, bIdx) => ({
                ...b,
                id: makeSafeId(`dup_bkp_${dIdx}_${eIdx}_${bIdx}`),
              })),
            }
          : {}),
      })),
    })),
  };
}

export function summarizeWorkoutPlan(plan: Pick<WorkoutPlan, 'days'>): WorkoutPlanSummary {
  const days = Array.isArray(plan.days) ? plan.days : [];
  let totalExercises = 0;
  let totalSets = 0;
  const muscleSet = new Set<MuscleGroup>();

  for (const day of days) {
    const exercises = Array.isArray(day.exercises) ? day.exercises : [];
    totalExercises += exercises.length;
    for (const ex of exercises) {
      totalSets += Number.isFinite(ex.sets) ? Math.max(0, Math.round(ex.sets)) : 0;
      const group = classifyExercise(ex.name, ex.muscleGroup).primary;
      muscleSet.add(group);
    }
  }

  const muscleGroups = MUSCLE_GROUP_ORDER.filter((g) => muscleSet.has(g));
  const muscleEmojis = muscleGroups.map((g) => MUSCLE_GROUP_EMOJIS[g]);

  return {
    daysCount: days.length,
    totalExercises,
    totalSets,
    muscleGroups,
    muscleEmojis,
  };
}
