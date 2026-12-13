'use client';

import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  CircleHelp,
  MessageCircle,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  X,
} from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ApiError, apiFetch } from '@/lib/api';
import type { Language, SymptomFollowUp, SymptomIntakeResponse } from '@/lib/types';
import { cn } from '@/lib/utils';

type Stage = 'describe' | 'questions' | 'result';
type GroupId = 'common' | 'breathing' | 'stomach' | 'skin' | 'bones' | 'other';

type Localized = Record<Language, string>;

interface SymptomOption {
  id: string;
  group: GroupId;
  labels: Localized;
}

interface QuestionOption {
  value: string;
  labels: Localized;
}

interface QuestionMeta {
  help: Localized;
  options: QuestionOption[];
}

interface Copy {
  title: string;
  intro: string;
  searchPlaceholder: string;
  common: string;
  browse: string;
  selected: string;
  noMatch: string;
  detailsLabel: string;
  detailsPlaceholder: string;
  continue: string;
  startOver: string;
  emergency: string;
  questionProgress: (index: number, total: number) => string;
  chooseOne: string;
  whyWeAsk: string;
  genericHelp: string;
  typeAnswer: string;
  answerPlaceholder: string;
  skip: string;
  back: string;
  next: string;
  seeSummary: string;
  yourSymptoms: string;
  resultsTitle: string;
  inYourWords: string;
  redFlags: string;
  summary: string;
  summaryHelp: string;
  nextSteps: string;
  aiGenerated: string;
  chatCta: string;
  answers: string;
  disclaimer: string;
  newCheck: string;
  close: string;
  preparing: string;
}

const GROUPS: { id: GroupId; labels: Localized }[] = [
  { id: 'common', labels: { en: 'Common symptoms', hi: 'सामान्य लक्षण', mr: 'सामान्य लक्षणे' } },
  {
    id: 'breathing',
    labels: { en: 'Breathing and chest', hi: 'सांस और सीना', mr: 'श्वास आणि छाती' },
  },
  { id: 'stomach', labels: { en: 'Stomach and digestion', hi: 'पेट और पाचन', mr: 'पोट आणि पचन' } },
  { id: 'skin', labels: { en: 'Skin', hi: 'त्वचा', mr: 'त्वचा' } },
  { id: 'bones', labels: { en: 'Bones and joints', hi: 'हड्डी और जोड़', mr: 'हाडे आणि सांधे' } },
  { id: 'other', labels: { en: 'Other', hi: 'अन्य', mr: 'इतर' } },
];

const SYMPTOMS: SymptomOption[] = [
  { id: 'fever', group: 'common', labels: { en: 'Fever', hi: 'बुखार', mr: 'ताप' } },
  { id: 'cough', group: 'common', labels: { en: 'Cough', hi: 'खांसी', mr: 'खोकला' } },
  { id: 'headache', group: 'common', labels: { en: 'Headache', hi: 'सिरदर्द', mr: 'डोकेदुखी' } },
  {
    id: 'sore_throat',
    group: 'common',
    labels: { en: 'Sore throat', hi: 'गले में दर्द', mr: 'घसा दुखणे' },
  },
  {
    id: 'runny_nose',
    group: 'common',
    labels: { en: 'Runny nose', hi: 'नाक बहना', mr: 'नाक वाहणे' },
  },
  {
    id: 'body_ache',
    group: 'common',
    labels: { en: 'Body ache', hi: 'शरीर में दर्द', mr: 'अंगदुखी' },
  },
  { id: 'fatigue', group: 'common', labels: { en: 'Tiredness', hi: 'थकान', mr: 'थकवा' } },
  { id: 'dizziness', group: 'common', labels: { en: 'Dizziness', hi: 'चक्कर', mr: 'चक्कर' } },
  {
    id: 'shortness_of_breath',
    group: 'breathing',
    labels: { en: 'Shortness of breath', hi: 'सांस लेने में कठिनाई', mr: 'दम लागणे' },
  },
  {
    id: 'chest_pain',
    group: 'breathing',
    labels: { en: 'Chest pain', hi: 'सीने में दर्द', mr: 'छातीत दुखणे' },
  },
  {
    id: 'wheezing',
    group: 'breathing',
    labels: { en: 'Wheezing', hi: 'घरघराहट', mr: 'श्वास घेताना घरघर' },
  },
  {
    id: 'palpitations',
    group: 'breathing',
    labels: { en: 'Heart racing', hi: 'दिल की धड़कन तेज', mr: 'हृदयाचे ठोके वेगाने' },
  },
  { id: 'nausea', group: 'stomach', labels: { en: 'Nausea', hi: 'मतली', mr: 'मळमळ' } },
  { id: 'vomiting', group: 'stomach', labels: { en: 'Vomiting', hi: 'उल्टी', mr: 'उलटी' } },
  { id: 'diarrhea', group: 'stomach', labels: { en: 'Diarrhea', hi: 'दस्त', mr: 'जुलाब' } },
  {
    id: 'constipation',
    group: 'stomach',
    labels: { en: 'Constipation', hi: 'कब्ज', mr: 'बद्धकोष्ठता' },
  },
  {
    id: 'stomach_pain',
    group: 'stomach',
    labels: { en: 'Stomach pain', hi: 'पेट दर्द', mr: 'पोटदुखी' },
  },
  { id: 'rash', group: 'skin', labels: { en: 'Rash', hi: 'दाने', mr: 'पुरळ' } },
  { id: 'itching', group: 'skin', labels: { en: 'Itching', hi: 'खुजली', mr: 'खाज' } },
  { id: 'swelling', group: 'skin', labels: { en: 'Swelling', hi: 'सूजन', mr: 'सूज' } },
  { id: 'back_pain', group: 'bones', labels: { en: 'Back pain', hi: 'कमर दर्द', mr: 'पाठदुखी' } },
  {
    id: 'joint_pain',
    group: 'bones',
    labels: { en: 'Joint pain', hi: 'जोड़ों में दर्द', mr: 'सांधेदुखी' },
  },
  {
    id: 'burning_urination',
    group: 'other',
    labels: { en: 'Burning when urinating', hi: 'पेशाब में जलन', mr: 'लघवीत जळजळ' },
  },
  {
    id: 'blurred_vision',
    group: 'other',
    labels: { en: 'Blurred vision', hi: 'धुंधला दिखना', mr: 'अस्पष्ट दिसणे' },
  },
  { id: 'ear_pain', group: 'other', labels: { en: 'Ear pain', hi: 'कान दर्द', mr: 'कानदुखी' } },
  { id: 'toothache', group: 'other', labels: { en: 'Toothache', hi: 'दांत दर्द', mr: 'दातदुखी' } },
];

const COPY: Record<Language, Copy> = {
  en: {
    title: 'Symptom check',
    intro:
      'Not sure what to call it? Pick the closest symptoms below, or describe how you feel in your own words.',
    searchPlaceholder: 'Search symptoms, e.g. fever, cough, rash',
    common: 'Common symptoms',
    browse: 'Browse by body area',
    selected: 'Selected symptoms',
    noMatch: 'No match. Try another word, or describe it in the box below.',
    detailsLabel: 'Anything else you want to add? (optional)',
    detailsPlaceholder:
      'For example: it started yesterday, it is mild, and it gets worse at night.',
    continue: 'Continue',
    startOver: 'Start over',
    emergency: 'If this is an emergency, call 112 now. Do not wait for this check.',
    questionProgress: (index, total) => `Question ${index} of ${total}`,
    chooseOne: 'Choose the closest answer, or type your own.',
    whyWeAsk: 'Why we ask',
    genericHelp: 'This helps us prepare a clearer summary for a clinician.',
    typeAnswer: 'Or type your answer',
    answerPlaceholder: 'For example: it started two days ago',
    skip: 'Skip',
    back: 'Back',
    next: 'Next',
    seeSummary: 'See summary',
    yourSymptoms: 'Your symptoms',
    resultsTitle: 'Your symptom summary',
    inYourWords: 'What you told us',
    redFlags: 'Possible warning signs',
    summary: 'Editable summary',
    summaryHelp: 'Edit this before sharing it with a clinician. It is not sent automatically.',
    nextSteps: 'What you can do next',
    aiGenerated: 'AI-generated',
    chatCta: 'Ask a follow-up in chat',
    answers: 'Your answers',
    disclaimer:
      'This is a summary, not a diagnosis or prescription. A qualified healthcare professional must assess your symptoms.',
    newCheck: 'Start a new check',
    close: 'Close',
    preparing: 'Preparing your summary…',
  },
  hi: {
    title: 'लक्षण जाँच',
    intro:
      'नाम समझ नहीं आ रहा? नीचे से नज़दीकी लक्षण चुनें, या अपने शब्दों में बताएं कि कैसा महसूस हो रहा है।',
    searchPlaceholder: 'लक्षण खोजें, जैसे बुखार, खांसी, दाने',
    common: 'सामान्य लक्षण',
    browse: 'शरीर के हिस्से से चुनें',
    selected: 'चुने गए लक्षण',
    noMatch: 'कोई मेल नहीं मिला। दूसरा शब्द लिखें, या नीचे अपने शब्दों में बताएं।',
    detailsLabel: 'कुछ और बताना चाहेंगे? (वैकल्पिक)',
    detailsPlaceholder: 'जैसे: कल से है, हल्का है, और रात में बढ़ जाता है।',
    continue: 'आगे बढ़ें',
    startOver: 'फिर से शुरू करें',
    emergency: 'अगर यह आपातकाल है, तो अभी 112 पर कॉल करें। इस जाँच का इंतज़ार न करें।',
    questionProgress: (index, total) => `प्रश्न ${index} / ${total}`,
    chooseOne: 'सबसे नज़दीकी उत्तर चुनें, या अपना उत्तर लिखें।',
    whyWeAsk: 'यह क्यों पूछते हैं',
    genericHelp: 'इससे हम डॉक्टर के लिए साफ़ सारांश बना पाते हैं।',
    typeAnswer: 'या अपना उत्तर लिखें',
    answerPlaceholder: 'जैसे: दो दिन पहले शुरू हुआ',
    skip: 'छोड़ें',
    back: 'पीछे',
    next: 'आगे',
    seeSummary: 'सारांश देखें',
    yourSymptoms: 'आपके लक्षण',
    resultsTitle: 'आपके लक्षणों का सारांश',
    inYourWords: 'आपने क्या बताया',
    redFlags: 'संभावित चेतावनी संकेत',
    summary: 'बदलने योग्य सारांश',
    summaryHelp: 'डॉक्टर को दिखाने से पहले इसे बदल सकते हैं। यह अपने आप नहीं भेजा जाता।',
    nextSteps: 'आगे क्या कर सकते हैं',
    aiGenerated: 'AI द्वारा तैयार',
    chatCta: 'चैट में आगे पूछें',
    answers: 'आपके उत्तर',
    disclaimer:
      'यह सारांश है, निदान या नुस्खा नहीं। आपके लक्षणों की जाँच योग्य स्वास्थ्य पेशेवर को करनी चाहिए।',
    newCheck: 'नई जाँच शुरू करें',
    close: 'बंद करें',
    preparing: 'आपका सारांश तैयार हो रहा है…',
  },
  mr: {
    title: 'लक्षण तपासणी',
    intro:
      'नाव समजत नाही? खालीलपैकी जवळची लक्षणे निवडा, किंवा तुम्हाला कसे वाटते ते तुमच्या शब्दांत सांगा.',
    searchPlaceholder: 'लक्षणे शोधा, उदा. ताप, खोकला, पुरळ',
    common: 'सामान्य लक्षणे',
    browse: 'शरीराच्या भागानुसार निवडा',
    selected: 'निवडलेली लक्षणे',
    noMatch: 'जुळणी सापडली नाही. दुसरा शब्द लिहा, किंवा खाली तुमच्या शब्दांत सांगा.',
    detailsLabel: 'अजून काही सांगायचे आहे? (ऐच्छिक)',
    detailsPlaceholder: 'उदा. कालपासून आहे, सौम्य आहे, आणि रात्री वाढते.',
    continue: 'पुढे जा',
    startOver: 'पुन्हा सुरू करा',
    emergency: 'ही आपत्कालीन स्थिती असल्यास आत्ताच 112 वर कॉल करा. या तपासणीची वाट पाहू नका.',
    questionProgress: (index, total) => `प्रश्न ${index} / ${total}`,
    chooseOne: 'जवळचे उत्तर निवडा, किंवा तुमचे उत्तर लिहा.',
    whyWeAsk: 'हे का विचारतो',
    genericHelp: 'यामुळे डॉक्टरांसाठी स्पष्ट सारांश तयार होतो.',
    typeAnswer: 'किंवा तुमचे उत्तर लिहा',
    answerPlaceholder: 'उदा. दोन दिवसांपूर्वी सुरू झाले',
    skip: 'वगळा',
    back: 'मागे',
    next: 'पुढे',
    seeSummary: 'सारांश पहा',
    yourSymptoms: 'तुमची लक्षणे',
    resultsTitle: 'तुमच्या लक्षणांचा सारांश',
    inYourWords: 'तुम्ही काय सांगितले',
    redFlags: 'संभाव्य धोक्याची लक्षणे',
    summary: 'बदलता येणारा सारांश',
    summaryHelp: 'डॉक्टरांना दाखवण्यापूर्वी हे बदलू शकता. हे स्वतःहून पाठवले जात नाही.',
    nextSteps: 'पुढे काय करू शकता',
    aiGenerated: 'AI द्वारे तयार',
    chatCta: 'चॅटमध्ये पुढे विचारा',
    answers: 'तुमची उत्तरे',
    disclaimer:
      'हा सारांश आहे, निदान किंवा औषधोपचार नाही. तुमच्या लक्षणांचे मूल्यांकन पात्र आरोग्य व्यावसायिकाने करावे.',
    newCheck: 'नवीन तपासणी सुरू करा',
    close: 'बंद करा',
    preparing: 'तुमचा सारांश तयार होत आहे…',
  },
};

const QUESTION_META: Record<string, QuestionMeta> = {
  onset: {
    help: {
      en: 'Knowing when it started helps a clinician judge how urgent it may be.',
      hi: 'कब शुरू हुआ यह जानने से डॉक्टर को गंभीरता समझने में मदद मिलती है।',
      mr: 'कधी सुरू झाले हे कळल्यास डॉक्टरांना गंभीरता समजण्यास मदत होते.',
    },
    options: [
      { value: 'Today', labels: { en: 'Today', hi: 'आज', mr: 'आज' } },
      { value: 'Yesterday', labels: { en: 'Yesterday', hi: 'कल', mr: 'काल' } },
      { value: '2 days ago', labels: { en: '2 days ago', hi: '2 दिन पहले', mr: '2 दिवसांपूर्वी' } },
      { value: '1 week ago', labels: { en: '1 week ago', hi: '1 हफ्ते पहले', mr: '1 आठवड्यापूर्वी' } },
      {
        value: 'More than 1 week',
        labels: { en: 'More than 1 week', hi: '1 हफ्ते से ज्यादा', mr: '1 आठवड्यापेक्षा जास्त' },
      },
    ],
  },
  duration: {
    help: {
      en: 'Duration helps separate a short illness from something that needs follow-up.',
      hi: 'अवधि से छोटी बीमारी और लंबे समय की समस्या में फर्क समझने में मदद मिलती है।',
      mr: 'कालावधीमुळे थोड्या काळाचा त्रास आणि दीर्घकालीन समस्या वेगळी करण्यास मदत होते.',
    },
    options: [
      { value: '1 day', labels: { en: '1 day', hi: '1 दिन', mr: '1 दिवस' } },
      { value: '3 days', labels: { en: '3 days', hi: '3 दिन', mr: '3 दिवस' } },
      { value: '1 week', labels: { en: '1 week', hi: '1 हफ्ता', mr: '1 आठवडा' } },
      { value: '1 month', labels: { en: '1 month', hi: '1 महीना', mr: '1 महिना' } },
      {
        value: 'More than 1 month',
        labels: { en: 'More than 1 month', hi: '1 महीने से ज्यादा', mr: '1 महिन्यापेक्षा जास्त' },
      },
    ],
  },
  severity: {
    help: {
      en: 'Choose the closest match. There is no wrong answer; describe it in your own words if you prefer.',
      hi: 'सबसे नज़दीकी विकल्प चुनें। कोई गलत उत्तर नहीं है; चाहें तो अपने शब्दों में बताएं।',
      mr: 'जवळचा पर्याय निवडा. चुकीचे उत्तर नाही; हवे असल्यास तुमच्या शब्दांत सांगा.',
    },
    options: [
      { value: 'Mild', labels: { en: 'Mild', hi: 'हल्का', mr: 'सौम्य' } },
      { value: 'Moderate', labels: { en: 'Moderate', hi: 'मध्यम', mr: 'मध्यम' } },
      { value: 'Severe', labels: { en: 'Severe', hi: 'गंभीर', mr: 'गंभीर' } },
      { value: 'Not sure', labels: { en: 'Not sure', hi: 'पता नहीं', mr: 'माहीत नाही' } },
    ],
  },
  progression: {
    help: {
      en: 'A symptom that is getting worse may need faster medical advice.',
      hi: 'बिगड़ता लक्षण जल्दी डॉक्टर की सलाह की जरूरत बता सकता है।',
      mr: 'वाढणारे लक्षण लवकर वैद्यकीय सल्ल्याची गरज दर्शवू शकते.',
    },
    options: [
      { value: 'Getting better', labels: { en: 'Getting better', hi: 'बेहतर हो रहा है', mr: 'बरे होत आहे' } },
      { value: 'About the same', labels: { en: 'About the same', hi: 'वैसा ही है', mr: 'तसेच आहे' } },
      { value: 'Getting worse', labels: { en: 'Getting worse', hi: 'बिगड़ रहा है', mr: 'वाईट होत आहे' } },
      { value: 'Not sure', labels: { en: 'Not sure', hi: 'पता नहीं', mr: 'माहीत नाही' } },
    ],
  },
  associated: {
    help: {
      en: 'Other symptoms can change what kind of care you need.',
      hi: 'अन्य लक्षण बदल सकते हैं कि आपको किस तरह की देखभाल चाहिए।',
      mr: 'इतर लक्षणे कोणत्या प्रकारची काळजी आवश्यक आहे हे बदलू शकतात.',
    },
    options: [
      { value: 'Fever', labels: { en: 'Fever', hi: 'बुखार', mr: 'ताप' } },
      { value: 'Vomiting', labels: { en: 'Vomiting', hi: 'उल्टी', mr: 'उलटी' } },
      { value: 'Rash', labels: { en: 'Rash', hi: 'दाने', mr: 'पुरळ' } },
      { value: 'None of these', labels: { en: 'None of these', hi: 'इनमें से कोई नहीं', mr: 'यापैकी काही नाही' } },
      { value: 'Not sure', labels: { en: 'Not sure', hi: 'पता नहीं', mr: 'माहीत नाही' } },
    ],
  },
};

const QUESTION_LABELS: Record<string, string> = {
  onset: 'When it started',
  duration: 'How long it has lasted',
  severity: 'How severe it is',
  progression: 'Whether it is getting better or worse',
  associated: 'Other symptoms',
};

const QUESTION_TITLES: Record<string, Localized> = {
  onset: { en: 'When it started', hi: 'कब शुरू हुआ', mr: 'कधी सुरू झाले' },
  duration: { en: 'How long it has lasted', hi: 'कितने समय से है', mr: 'किती काळापासून आहे' },
  severity: { en: 'How severe it is', hi: 'कितना गंभीर है', mr: 'किती गंभीर आहे' },
  progression: {
    en: 'Getting better or worse',
    hi: 'बेहतर या बिगड़ रहा है',
    mr: 'बरे किंवा वाईट होत आहे',
  },
  associated: { en: 'Other symptoms', hi: 'अन्य लक्षण', mr: 'इतर लक्षणे' },
};

function composeMessage(
  selected: SymptomOption[],
  details: string,
  answers: Record<string, string>,
  language: Language,
): string {
  const parts: string[] = [];
  if (selected.length) {
    parts.push(`Symptoms: ${selected.map((symptom) => symptom.labels[language]).join(', ')}`);
  }
  if (details.trim()) parts.push(details.trim());
  for (const [id, value] of Object.entries(answers)) {
    if (value.trim()) parts.push(`${QUESTION_LABELS[id] ?? id}: ${value.trim()}`);
  }
  return parts.join('. ');
}

export interface SymptomChatSeed {
  summary: string;
  nextSteps: string[];
}

export function SymptomIntakePanel({
  language,
  onClose,
  onSeedChat,
  onOpenChat,
}: {
  language: Language;
  onClose: () => void;
  onSeedChat?: (seed: SymptomChatSeed) => void;
  onOpenChat?: () => void;
}) {
  const copy = COPY[language];
  const [stage, setStage] = useState<Stage>('describe');
  const [selected, setSelected] = useState<string[]>([]);
  const [details, setDetails] = useState('');
  const [query, setQuery] = useState('');
  const [questions, setQuestions] = useState<SymptomFollowUp[]>([]);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [asked, setAsked] = useState<string[]>([]);
  const [selectedAnswer, setSelectedAnswer] = useState('');
  const [customAnswer, setCustomAnswer] = useState('');
  const [result, setResult] = useState<SymptomIntakeResponse | null>(null);
  const [summaryDraft, setSummaryDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const seededRef = useRef('');

  const selectedSymptoms = useMemo(
    () => SYMPTOMS.filter((symptom) => selected.includes(symptom.id)),
    [selected],
  );
  const currentQuestion = questions[questionIndex];
  const currentMeta = currentQuestion ? QUESTION_META[currentQuestion.id] : undefined;
  const effectiveAnswer = customAnswer.trim() || selectedAnswer;
  const canStart = selected.length > 0 || details.trim().length > 0;

  const filteredSymptoms = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return [];
    return SYMPTOMS.filter((symptom) =>
      Object.values(symptom.labels).some((label) => label.toLowerCase().includes(term)),
    );
  }, [query]);

  function toggleSymptom(id: string) {
    setSelected((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  }

  function reset() {
    setStage('describe');
    setSelected([]);
    setDetails('');
    setQuery('');
    setQuestions([]);
    setQuestionIndex(0);
    setAnswers({});
    setAsked([]);
    setSelectedAnswer('');
    setCustomAnswer('');
    setResult(null);
    setSummaryDraft('');
    setError('');
  }

  function backToDescribe() {
    setStage('describe');
    setQuestions([]);
    setQuestionIndex(0);
    setAnswers({});
    setAsked([]);
    setSelectedAnswer('');
    setCustomAnswer('');
    setResult(null);
    setError('');
  }

  async function callIntake(nextAnswers: Record<string, string>, initial: boolean) {
    if (loading) return;
    const message = composeMessage(selectedSymptoms, details, nextAnswers, language);
    if (!message) return;
    setLoading(true);
    setError('');
    try {
      const askedIds = initial
        ? []
        : Array.from(new Set([...asked, ...Object.keys(nextAnswers)]));
      const response = await apiFetch<SymptomIntakeResponse>('/icare/symptom-intake', {
        method: 'POST',
        body: JSON.stringify({ message, language, askedQuestions: askedIds }),
      });
      setResult(response);
      setSummaryDraft(response.summary);
      setAsked((current) =>
        Array.from(new Set([...current, ...response.followUpQuestions.map((question) => question.id)])),
      );
      if (response.emergency || response.followUpQuestions.length === 0) {
        setStage('result');
        if (!response.emergency && onSeedChat && seededRef.current !== response.requestId) {
          seededRef.current = response.requestId;
          onSeedChat({ summary: response.summary, nextSteps: response.nextSteps });
        }
      } else {
        setQuestions(response.followUpQuestions);
        setQuestionIndex(0);
        setStage('questions');
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'The symptom check could not be completed. Please try again.',
      );
    } finally {
      setLoading(false);
    }
  }

  function startCheck() {
    if (!canStart) return;
    setAnswers({});
    setQuestions([]);
    setAsked([]);
    setResult(null);
    setError('');
    void callIntake({}, true);
  }

  function answerQuestion() {
    if (!currentQuestion || !effectiveAnswer) return;
    const nextAnswers = { ...answers, [currentQuestion.id]: effectiveAnswer };
    setAnswers(nextAnswers);
    setSelectedAnswer('');
    setCustomAnswer('');
    if (questionIndex + 1 < questions.length) {
      setQuestionIndex((index) => index + 1);
      return;
    }
    void callIntake(nextAnswers, false);
  }

  function skipQuestion() {
    if (!currentQuestion) return;
    const nextAnswers = { ...answers, [currentQuestion.id]: 'Not sure' };
    setAnswers(nextAnswers);
    setSelectedAnswer('');
    setCustomAnswer('');
    if (questionIndex + 1 < questions.length) {
      setQuestionIndex((index) => index + 1);
      return;
    }
    void callIntake(nextAnswers, false);
  }

  function backQuestion() {
    if (questionIndex === 0) {
      backToDescribe();
      return;
    }
    setQuestionIndex((index) => index - 1);
    setSelectedAnswer('');
    setCustomAnswer('');
  }

  const selectedChips = selectedSymptoms.length ? (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{copy.selected}</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {selectedSymptoms.map((symptom) => (
          <button
            key={symptom.id}
            type="button"
            onClick={() => toggleSymptom(symptom.id)}
            className="inline-flex items-center gap-1.5 rounded-full border border-teal/30 bg-teal-soft px-3 py-1.5 text-xs font-medium text-teal-dark hover:border-teal"
          >
            {symptom.labels[language]}
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  ) : null;

  return (
    <section className="rounded-xl border border-border bg-surface p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-soft text-teal">
            <Stethoscope className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-navy">{copy.title}</h2>
            <p className="mt-0.5 text-xs leading-relaxed text-muted">{copy.intro}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={copy.close}
          className="rounded p-1 text-muted hover:bg-page hover:text-navy"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {error ? (
        <Alert variant="error" className="mt-3">
          {error}
        </Alert>
      ) : null}

      {stage === 'describe' ? (
        <div className="mt-4 space-y-4">
          <div>
            <label htmlFor="symptom-search" className="sr-only">
              {copy.searchPlaceholder}
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                id="symptom-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={copy.searchPlaceholder}
                className="w-full rounded-lg border border-border bg-white py-2.5 pl-9 pr-3 text-sm text-body placeholder:text-muted/70 focus:border-teal focus:outline-none focus:ring-2 focus:ring-teal/20"
              />
            </div>
          </div>

          {selectedChips}

          <p className="text-xs font-medium text-muted">{copy.browse}</p>
          <div className="max-h-80 overflow-y-auto rounded-lg border border-border bg-white p-3 scroll-slim">
            {query.trim() ? (
              filteredSymptoms.length ? (
                <div className="flex flex-wrap gap-2">
                  {filteredSymptoms.map((symptom) => (
                    <button
                      key={symptom.id}
                      type="button"
                      aria-pressed={selected.includes(symptom.id)}
                      onClick={() => toggleSymptom(symptom.id)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                        selected.includes(symptom.id)
                          ? 'border-teal bg-teal-soft text-teal-dark'
                          : 'border-border bg-white text-body hover:border-teal/40 hover:bg-page',
                      )}
                    >
                      {selected.includes(symptom.id) ? (
                        <Check className="h-3 w-3" aria-hidden="true" />
                      ) : null}
                      {symptom.labels[language]}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="px-1 py-3 text-sm text-muted">{copy.noMatch}</p>
              )
            ) : (
              <div className="space-y-3">
                {GROUPS.map((group) => (
                  <div key={group.id}>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                      {group.labels[language]}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      {SYMPTOMS.filter((symptom) => symptom.group === group.id).map((symptom) => (
                        <button
                          key={symptom.id}
                          type="button"
                          aria-pressed={selected.includes(symptom.id)}
                          onClick={() => toggleSymptom(symptom.id)}
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                            selected.includes(symptom.id)
                              ? 'border-teal bg-teal-soft text-teal-dark'
                              : 'border-border bg-white text-body hover:border-teal/40 hover:bg-page',
                          )}
                        >
                          {selected.includes(symptom.id) ? (
                            <Check className="h-3 w-3" aria-hidden="true" />
                          ) : null}
                          {symptom.labels[language]}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <label htmlFor="symptom-details" className="block text-sm font-medium text-navy">
              {copy.detailsLabel}
            </label>
            <textarea
              id="symptom-details"
              value={details}
              onChange={(event) => setDetails(event.target.value)}
              rows={3}
              maxLength={2000}
              placeholder={copy.detailsPlaceholder}
              className="mt-1 w-full resize-y rounded-lg border border-border bg-white px-3 py-2.5 text-sm text-body placeholder:text-muted/70 focus:border-teal focus:outline-none focus:ring-2 focus:ring-teal/20"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={startCheck} loading={loading} disabled={!canStart}>
              <Sparkles className="h-4 w-4" aria-hidden="true" /> {copy.continue}
            </Button>
            {selected.length || details.trim() ? (
              <Button variant="secondary" onClick={reset}>
                <RotateCcw className="h-4 w-4" aria-hidden="true" /> {copy.startOver}
              </Button>
            ) : null}
          </div>

          <p className="flex items-start gap-2 rounded-lg bg-warning-bg px-3 py-2 text-xs leading-relaxed text-body">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
            <span>{copy.emergency}</span>
          </p>
        </div>
      ) : null}

      {stage === 'questions' && currentQuestion ? (
        <div className="mt-4 space-y-4">
          {selectedChips}

          <div>
            <div className="flex items-center justify-between gap-3 text-xs font-medium text-muted">
              <span>{copy.questionProgress(questionIndex + 1, questions.length)}</span>
              <span>{copy.chooseOne}</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-page">
              <div
                className="h-1.5 rounded-full bg-teal transition-all"
                style={{ width: `${((questionIndex + 1) / questions.length) * 100}%` }}
              />
            </div>
          </div>

          <div className="rounded-xl border border-border bg-page/60 p-4">
            <h3 className="text-base font-semibold leading-snug text-navy">{currentQuestion.question}</h3>
            <p className="mt-2 flex items-start gap-1.5 text-xs leading-relaxed text-muted">
              <CircleHelp className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal" aria-hidden="true" />
              <span>
                <span className="font-semibold text-navy">{copy.whyWeAsk}: </span>
                {currentMeta?.help[language] ?? copy.genericHelp}
              </span>
            </p>

            {currentMeta?.options.length ? (
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {currentMeta.options.map((option) => {
                  const active = selectedAnswer === option.value && !customAnswer.trim();
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setSelectedAnswer(option.value);
                        setCustomAnswer('');
                      }}
                      className={cn(
                        'flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left text-sm font-medium transition-colors',
                        active
                          ? 'border-teal bg-teal-soft text-teal-dark'
                          : 'border-border bg-white text-body hover:border-teal/40 hover:bg-page',
                      )}
                    >
                      <span>{option.labels[language]}</span>
                      {active ? <Check className="h-4 w-4 shrink-0 text-teal" aria-hidden="true" /> : null}
                    </button>
                  );
                })}
              </div>
            ) : null}

            <label htmlFor="symptom-answer" className="mt-3 block text-xs font-medium text-navy">
              {copy.typeAnswer}
            </label>
            <input
              id="symptom-answer"
              value={customAnswer}
              onChange={(event) => {
                setCustomAnswer(event.target.value);
                if (event.target.value.trim()) setSelectedAnswer('');
              }}
              placeholder={copy.answerPlaceholder}
              className="mt-1 w-full rounded-lg border border-border bg-white px-3 py-2.5 text-sm text-body placeholder:text-muted/70 focus:border-teal focus:outline-none focus:ring-2 focus:ring-teal/20"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={backQuestion} disabled={loading}>
              <ChevronLeft className="h-4 w-4" aria-hidden="true" /> {copy.back}
            </Button>
            <Button variant="ghost" onClick={skipQuestion} disabled={loading}>
              {copy.skip}
            </Button>
            <Button onClick={answerQuestion} loading={loading} disabled={!effectiveAnswer}>
              {questionIndex + 1 === questions.length ? copy.seeSummary : copy.next}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            {loading ? <span className="text-xs text-muted">{copy.preparing}</span> : null}
          </div>
        </div>
      ) : null}

      {stage === 'result' && result ? (
        <div className="mt-4 space-y-4">
          {result.emergency && result.emergencyGuidance ? (
            <Alert variant="error" title={copy.redFlags}>
              {result.emergencyGuidance}
            </Alert>
          ) : null}

          <div className="rounded-xl border border-teal/20 bg-teal-soft/50 p-4">
            <h3 className="flex items-center gap-2 text-base font-semibold text-navy">
              <CheckCircle2 className="h-4 w-4 text-teal" aria-hidden="true" /> {copy.resultsTitle}
            </h3>
            <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-muted">
              {copy.inYourWords}
            </p>
            <ul className="mt-2 space-y-1.5">
              {result.reportedSymptoms.map((symptom, index) => (
                <li
                  key={`${symptom.start}-${index}`}
                  className="rounded-lg bg-white/70 px-3 py-2 text-sm text-body"
                >
                  “{symptom.wording}”
                </li>
              ))}
            </ul>
          </div>

          {result.redFlags.length ? (
            <section>
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-navy">
                <AlertTriangle className="h-4 w-4 text-error" aria-hidden="true" /> {copy.redFlags}
              </h3>
              <ul className="mt-2 space-y-1.5">
                {result.redFlags.map((flag) => (
                  <li key={flag.id} className="rounded-lg bg-error-bg px-3 py-2 text-sm text-body">
                    <span className="font-semibold text-error">{flag.label}</span>
                    <span className="text-muted"> · matched “{flag.matchedText}”</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {Object.keys(answers).length ? (
            <section>
              <h3 className="text-sm font-semibold text-navy">{copy.answers}</h3>
              <dl className="mt-2 space-y-1.5">
                {Object.entries(answers).map(([id, value]) => {
                  const option = QUESTION_META[id]?.options.find((item) => item.value === value);
                  return (
                    <div
                      key={id}
                      className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg bg-page px-3 py-2 text-sm"
                    >
                      <dt className="text-muted">{QUESTION_TITLES[id]?.[language] ?? id}</dt>
                      <dd className="font-medium text-body">{option?.labels[language] ?? value}</dd>
                    </div>
                  );
                })}
              </dl>
            </section>
          ) : null}

          <section>
            <h3 className="text-sm font-semibold text-navy">{copy.summary}</h3>
            <p className="mt-0.5 text-xs text-muted">{copy.summaryHelp}</p>
            <textarea
              value={summaryDraft}
              onChange={(event) => setSummaryDraft(event.target.value)}
              rows={5}
              className="mt-2 w-full resize-y rounded-lg border border-border bg-white px-3 py-2.5 text-sm text-body focus:border-teal focus:outline-none focus:ring-2 focus:ring-teal/20"
            />
          </section>

          <section>
            <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold text-navy">
              {copy.nextSteps}
              {result.nextStepsSource === 'ai' ? (
                <span className="rounded-full bg-teal-soft px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-teal-dark">
                  {copy.aiGenerated}
                </span>
              ) : null}
            </h3>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-body">
              {result.nextSteps.map((step, index) => (
                <li key={`${step}-${index}`}>{step}</li>
              ))}
            </ul>
          </section>

          <div className="flex items-start gap-2 rounded-lg border border-border bg-page px-3 py-3 text-xs leading-relaxed text-muted">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal" aria-hidden="true" />
            <span>{result.disclaimer || copy.disclaimer}</span>
          </div>

          <div className="flex flex-wrap gap-2">
            {onOpenChat ? (
              <Button variant="secondary" onClick={onOpenChat}>
                <MessageCircle className="h-4 w-4" aria-hidden="true" /> {copy.chatCta}
              </Button>
            ) : null}
            <Button variant="secondary" onClick={reset}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" /> {copy.newCheck}
            </Button>
            <Button variant="ghost" onClick={onClose}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {copy.close}
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
