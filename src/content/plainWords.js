// Plain words for every disease: a short description a story can show under a
// disease's name, for a viewer with no science or medical background. Each
// gloss simplifies what the site already says about the disease (its
// `description` and its `whatItIs`) and adds no claim of its own.
import { ringGroup, GROUP } from '../utils/lookState';

// One phrase per category, with its article, for a disease not in PLAIN.
export const CATEGORY_WORDS = {
  tropical: 'a tropical disease',
  cancer: 'a cancer',
  infectious: 'an infection',
  cardiovascular: 'a heart or blood vessel disease',
  neurological: 'a disease of the brain or nerves',
  metabolic: 'a disease of how the body uses food',
  autoimmune: 'a disease where the body attacks itself',
  genetic: 'a disease passed down in genes',
  respiratory: 'a lung or breathing disease',
  mental: 'a mental health condition',
};

// Keyed by disease id, grouped by category. `name` is set only where the
// data label is hard to show in a story (a parenthesis).
export const PLAIN = {
  // tropical
  dengue: { gloss: 'a virus spread by mosquitoes in warm regions' },
  malaria: { gloss: 'a parasite infection spread by mosquito bites' },
  chagas: { gloss: 'a parasite infection spread by kissing bugs' },
  leprosy: { gloss: 'a long-lasting infection of skin and nerves' },
  'buruli-ulcer': { gloss: 'a skin infection that destroys the flesh' },
  schistosomiasis: { gloss: 'a worm infection caught in dirty fresh water' },
  leishmaniasis: { gloss: 'a parasite infection spread by sandfly bites' },
  'sleeping-sickness': { gloss: 'an infection from fly bites that harms the brain', name: 'Sleeping Sickness' },
  'river-blindness': { gloss: 'a worm infection from fly bites that can blind' },
  'lymphatic-filariasis': { gloss: 'elephantiasis, severe swelling caused by worms' },
  trachoma: { gloss: 'an eye infection that can cause blindness' },
  'guinea-worm': { gloss: 'a worm infection caught from dirty water' },
  rabies: { gloss: 'a deadly infection spread by animal bites' },
  yaws: { gloss: 'a long-lasting infection of the skin and bones' },
  chikungunya: { gloss: 'a mosquito virus causing fever and joint pain' },
  leptospirosis: { gloss: 'an infection from animal urine in water or soil' },
  mycetoma: { gloss: 'a long-lasting infection under the skin of limbs' },
  echinococcosis: { gloss: 'a tapeworm infection that forms cysts in organs' },
  fascioliasis: { gloss: 'a liver worm infection from tainted water plants' },
  'soil-transmitted-helminths': { gloss: 'gut worms caught from dirty soil' },
  // cancer
  'breast-cancer': { gloss: 'a cancer that starts in the breast' },
  'lung-cancer': { gloss: 'a cancer of the lungs, linked to smoking' },
  'colon-cancer': { gloss: 'a cancer of the large bowel' },
  'pancreatic-cancer': { gloss: 'a cancer of the pancreas, often found late' },
  leukemia: { gloss: 'a cancer of the white blood cells' },
  lymphoma: { gloss: 'a cancer of the lymph nodes and lymph system' },
  'prostate-cancer': { gloss: 'a cancer of the prostate, common in men' },
  'ovarian-cancer': { gloss: "a women's cancer, often found at a late stage" },
  melanoma: { gloss: 'the deadliest skin cancer, linked to sunburn' },
  'liver-cancer': { gloss: 'a cancer that grows in a long-damaged liver' },
  'stomach-cancer': { gloss: 'a cancer of the stomach, tied to a germ and diet' },
  'cervical-cancer': { gloss: 'a cancer of the cervix, mostly caused by a virus' },
  'bladder-cancer': { gloss: 'a cancer of the bladder, linked to smoking' },
  'brain-cancer': { gloss: 'a cancer that starts in the brain' },
  'kidney-cancer': { gloss: 'a cancer of the kidneys, linked to smoking' },
  'thyroid-cancer': { gloss: 'a cancer of the thyroid gland, often treatable' },
  'esophageal-cancer': { gloss: 'a cancer of the food pipe, often deadly' },
  'multiple-myeloma': { gloss: 'a cancer of blood cells in the bone marrow' },
  'endometrial-cancer': { gloss: 'a cancer of the lining of the womb' },
  // infectious
  'hiv-aids': { gloss: 'a virus that attacks the immune system' },
  'covid-19': { gloss: 'a coronavirus illness that swept the world' },
  'hepatitis-b': { gloss: 'a liver infection spread by blood, body fluids' },
  'hepatitis-c': { gloss: 'a liver infection spread through blood' },
  influenza: { gloss: 'the flu, a contagious virus that returns yearly' },
  measles: { gloss: 'a very contagious virus with fever and a rash' },
  ebola: { gloss: 'a deadly fever virus that can cause bleeding' },
  cholera: { gloss: 'severe diarrhea caught from dirty water' },
  typhoid: { gloss: 'a lasting fever caught from dirty food or water' },
  plague: { gloss: 'an infection spread by flea bites or coughs', name: 'Plague' },
  mrsa: { gloss: 'a staph infection that resists antibiotics' },
  'c-difficile': { gloss: 'a gut infection causing severe diarrhea' },
  zika: { gloss: 'a mosquito virus that can harm unborn babies' },
  'west-nile-virus': { gloss: 'a mosquito virus that can harm brain and nerves' },
  norovirus: { gloss: 'a stomach bug that spreads very easily' },
  hpv: { gloss: 'the most common infection passed on by sex' },
  sepsis: { gloss: "the body's extreme reaction to an infection" },
  tetanus: { gloss: 'lockjaw, muscle spasms from germs in a wound' },
  rotavirus: { gloss: 'a virus giving young children severe diarrhea' },
  // cardiovascular
  'heart-disease': { gloss: 'narrowing of the vessels that feed the heart' },
  stroke: { gloss: 'a sudden loss of blood flow to the brain' },
  hypertension: { gloss: 'long-term high blood pressure' },
  atherosclerosis: { gloss: 'fatty buildup in artery walls that slows blood' },
  'heart-failure': { gloss: 'a heart that cannot pump blood well enough' },
  arrhythmia: { gloss: 'an irregular heartbeat' },
  'peripheral-artery-disease': { gloss: 'narrowed arteries reducing blood to the limbs' },
  'aortic-aneurysm': { gloss: 'a bulge in the main artery that may burst' },
  cardiomyopathy: { gloss: 'a heart muscle disease that makes pumping hard' },
  'deep-vein-thrombosis': { gloss: 'a blood clot in a deep vein, usually the leg' },
  'pulmonary-embolism': { gloss: 'a blood clot that blocks an artery in the lungs' },
  'rheumatic-heart-disease': { gloss: 'heart valve damage after a strep throat' },
  endocarditis: { gloss: 'an infection of the heart valves and lining' },
  myocarditis: { gloss: 'an inflamed heart muscle, often from a virus' },
  'congenital-heart-defects': { gloss: 'heart faults that a baby is born with' },
  preeclampsia: { gloss: 'dangerous high blood pressure in pregnancy' },
  // neurological
  'alzheimers-disease': { gloss: 'a brain disease that slowly destroys memory' },
  'parkinsons-disease': { gloss: 'a slow brain disease of shaking and stiffness' },
  epilepsy: { gloss: 'a brain condition that causes repeated seizures' },
  'multiple-sclerosis': { gloss: 'the body attacking the coating of its nerves' },
  als: { gloss: 'a fatal nerve disease that paralyzes muscles' },
  'huntingtons-disease': { gloss: 'an inherited disease that slowly harms the brain' },
  migraine: { gloss: 'repeated severe headaches, often with nausea' },
  neuropathy: { gloss: 'nerve damage causing pain and numbness' },
  meningitis: { gloss: "an infection of the brain and spine's lining" },
  'cerebral-palsy': { gloss: 'lasting movement problems from early brain harm' },
  'spinal-cord-injury': { gloss: 'spine damage causing loss of movement, feeling' },
  'traumatic-brain-injury': { gloss: 'brain damage from a blow to the head' },
  narcolepsy: { gloss: 'a disease of overwhelming daytime sleepiness' },
  'essential-tremor': { gloss: 'uncontrolled shaking, most often of the hands' },
  'prion-disease': { gloss: 'a fatal brain disease from misfolded proteins' },
  // metabolic
  'type-2-diabetes': { gloss: 'high blood sugar as the body resists insulin' },
  obesity: { gloss: 'excess body fat that harms health' },
  gout: { gloss: 'a painful arthritis from crystals in the joints' },
  nafld: { gloss: 'fat building up in the liver, not from alcohol' },
  'metabolic-syndrome': { gloss: 'a group of risks for heart disease and diabetes' },
  hyperlipidemia: { gloss: 'too much fat, like cholesterol, in the blood' },
  hypothyroidism: { gloss: 'an underactive thyroid that slows the body' },
  hyperthyroidism: { gloss: 'an overactive thyroid that speeds up the body' },
  osteoporosis: { gloss: 'thinning bones that break more easily' },
  phenylketonuria: { gloss: 'an inherited problem processing part of protein' },
  porphyria: { gloss: 'rare diseases that harm the nerves and skin' },
  'wilsons-disease': { gloss: 'inherited copper buildup in the liver and brain' },
  'chronic-kidney-disease': { gloss: 'a slow, lasting loss of kidney function' },
  cirrhosis: { gloss: 'late-stage scarring of the liver' },
  // autoimmune
  lupus: { gloss: 'a disease where the body attacks its own tissues' },
  'rheumatoid-arthritis': { gloss: 'the immune system attacking the joints' },
  'crohns-disease': { gloss: 'a long-term disease that inflames the gut' },
  'celiac-disease': { gloss: 'an immune reaction to gluten that harms the gut' },
  'type-1-diabetes': { gloss: 'the body destroying the cells that make insulin' },
  psoriasis: { gloss: 'a skin disease with itchy, dry, scaly patches' },
  'ulcerative-colitis': { gloss: 'a lasting disease that inflames the large bowel' },
  'sjogrens-syndrome': { gloss: 'an immune attack that dries the eyes and mouth' },
  vasculitis: { gloss: 'inflamed blood vessels that can slow blood flow' },
  scleroderma: { gloss: 'hardening of the skin and organs' },
  'myasthenia-gravis': { gloss: 'muscle weakness caused by an immune attack' },
  'ankylosing-spondylitis': { gloss: 'spine arthritis that can fuse the bones together' },
  endometriosis: { gloss: 'tissue like the womb lining growing outside it' },
  // genetic
  'cystic-fibrosis': { gloss: 'an inherited disease of thick mucus in the lungs' },
  'sickle-cell-disease': { gloss: 'an inherited blood disease of misshapen cells' },
  'down-syndrome': { gloss: 'an extra chromosome that affects development' },
  hemophilia: { gloss: 'an inherited disease where blood clots poorly' },
  thalassemia: { gloss: 'an inherited disease that lowers hemoglobin' },
  'marfan-syndrome': { gloss: 'an inherited condition of heart, eyes and bones' },
  'turner-syndrome': { gloss: 'a missing or partial X chromosome in females' },
  'duchenne-muscular-dystrophy': { gloss: 'a severe inherited disease that wastes muscles' },
  'fragile-x-syndrome': { gloss: 'an inherited cause of intellectual disability' },
  'tay-sachs-disease': { gloss: 'a fatal inherited disease that destroys nerves' },
  'gaucher-disease': { gloss: 'an inherited disease that enlarges organs' },
  'ehlers-danlos-syndrome': { gloss: 'inherited very loose joints and fragile skin' },
  'polycystic-kidney-disease': { gloss: 'inherited fluid-filled sacs growing in kidneys' },
  // respiratory
  asthma: { gloss: 'inflamed airways that make breathing hard' },
  copd: { gloss: 'a long-term lung disease making breathing hard' },
  pneumonia: { gloss: 'a lung infection that inflames the air sacs' },
  tuberculosis: { gloss: 'a deadly lung infection spread through the air' },
  'lung-fibrosis': { gloss: 'scarring of the lungs that keeps getting worse' },
  'sleep-apnea': { gloss: 'breathing that stops again and again in sleep' },
  bronchiectasis: { gloss: 'widened airways that cause cough and infections' },
  sarcoidosis: { gloss: 'small clumps of immune cells in lungs and organs' },
  'pulmonary-hypertension': { gloss: 'high blood pressure in the lung arteries' },
  'pleural-effusion': { gloss: 'fluid build-up between lung and chest wall' },
  'acute-respiratory-distress': { gloss: 'sudden, life-threatening lung damage' },
  pertussis: { gloss: 'whooping cough, a very contagious infection' },
  // mental
  depression: { gloss: 'long-lasting sadness and loss of interest' },
  schizophrenia: { gloss: 'a severe mental illness that affects thinking' },
  ptsd: { gloss: 'flashbacks and fear after a terrible event' },
  'anxiety-disorders': { gloss: 'conditions of excessive worry and fear' },
  'bipolar-disorder': { gloss: 'extreme mood swings between highs and lows' },
  ocd: { gloss: 'unwanted thoughts and urges to repeat actions' },
  adhd: { gloss: 'trouble focusing, overactive, acting on impulse' },
  'autism-spectrum-disorder': { gloss: 'differences in social communication and behavior' },
  'anorexia-nervosa': { gloss: 'an eating disorder causing dangerous weight loss' },
  'substance-use-disorder': { gloss: 'addiction, using drugs or alcohol despite harm' },
  'borderline-personality-disorder': { gloss: 'unstable moods, relationships and sense of self' },
  insomnia: { gloss: 'lasting trouble falling or staying asleep' },
};

export function glossOf(disease) {
  const p = PLAIN[disease.id];
  if (p) return p.gloss;
  return CATEGORY_WORDS[disease.category] || 'a disease';
}

export function plainName(disease) {
  const p = PLAIN[disease.id];
  return (p && p.name) || disease.label;
}

export function plainSource(disease) {
  return ringGroup(disease) === GROUP.GLOBAL
    ? 'Deaths: ' + disease.mortalitySource
    : 'No worldwide death count.';
}
