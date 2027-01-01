// The fixed health vocabulary in English, French and Chinese (API contract 05B, POST /search; log N307). A hit asks a
// person or hides a result, and a miss lets a word about health pass. So a doubtful word is in the list. It is not a
// diagnosis and it knows nothing of the text around the word.

// Written in lower case and without accents. A star stands for any ending.
const WORDS = `
  allerg* ambulance amput* anemi* anaemi* anesthe* anaesthe* angiogram antibiotic* antibod* antidepress* arthr* asthma*
  autism* biops* blood bloodwork bone* bronch* cancer* cardia* cardio* cataract* chemo* chiropract* cholesterol clinic clinics clinical
  clinician* colonoscop* concussion* contracepti* covid* dental dentist* dermat* diabet* diagnos* dialysis disease* doctor
  doctors dosage dose doses dr echocardiogram ecg ekg eczema endocrin* endoscop* epilep* fertility fracture* gastro*
  glaucoma glucose gynec* gynaec* health* hearing heart* hematolog* haematolog* hepat* hiv hospital hospitals hospitalis* hospitaliz* hypertens* hypotens*
  illness* immuni* immunolog* implant* infection* infusion* injur* inpatient* insulin kidney* lab labs laboratory lipid* lung* mammogra*
  maternity medic medical medically medicat* medicine* melanoma menopaus* mental migraine* miscarriage mri nephr* neurolog* nurse*
  obstet* oncolog* ophthalm* optometr* orthodont* orthop* outpatient* pacemaker* paediatr* pediatr* pathology patient patients
  pharmac* physio* physiotherap* pill pills pneumoni* podiatr* pregnan* prenatal prescription* prostate psych* radiolog*
  rehab* respiratory rheumat* rx seizure* sick sickness sleep specialist spine spinal stroke surger* surgic* surgeon* symptom*
  syndrome* therap* thyroid tooth teeth transplant* tumor* tumour* ultrasound* urolog* vaccin* virus* wound* xray* xrays
  accouchement analgesique* biopsie* cabinet-medical chirurgi* clinique* cardiaque* dentaire* dentiste* depistage* douleur*
  echographie* enceinte grossesse* gynecolog* hopital hopitaux infirmi* maladie* medecin* medical medicale medicales medicaux
  medicament* ordonnance* patiente* pediatre* posologie prise-de-sang radiographie* reeducation sang sante traitement* urgences
  vaccination*
  physician* gp hygienist* endodont* periodont* counselling counseling midwife midwives ivf osteopath* docteur* kinesith*
  ophtalmolog* sage-femme
`;
const PHRASES = [
  ...[
    "check up",
    "checkup",
    "check-up",
    "x ray",
    "x-ray",
    "ct scan",
    "cat scan",
    "pet scan",
    "bone density",
    "flu shot",
  ],
  ...[
    "booster shot",
    "root canal",
    "eye exam",
    "eye test",
    "test result",
    "test results",
    "urgent care",
    "walk in clinic",
  ],
  ...[
    "side effect",
    "side effects",
    "emergency room",
    "bilan de sante",
    "prise de sang",
    "examen de la vue",
    "arret maladie",
  ],
];
// Chinese has no spaces, so a part of the text is enough. Few characters are enough alone.
const CHINESE = [
  ...[
    "医院",
    "醫院",
    "医生",
    "醫生",
    "医师",
    "醫師",
    "医疗",
    "醫療",
    "医保",
    "醫保",
    "就医",
    "就醫",
    "诊所",
    "診所",
    "诊断",
    "診斷",
    "门诊",
    "門診",
  ],
  ...[
    "急诊",
    "急診",
    "复诊",
    "複診",
    "覆診",
    "会诊",
    "會診",
    "挂号",
    "掛號",
    "体检",
    "體檢",
    "化验",
    "化驗",
    "验血",
    "驗血",
    "血液",
    "血压",
    "血壓",
  ],
  ...[
    "血糖",
    "血脂",
    "尿检",
    "尿檢",
    "胆固醇",
    "膽固醇",
    "核磁",
    "磁共振",
    "超声",
    "超聲",
    "超音波",
    "心电图",
    "心電圖",
    "胃镜",
    "胃鏡",
    "肠镜",
    "腸鏡",
  ],
  ...[
    "活检",
    "活檢",
    "病理",
    "病历",
    "病歷",
    "疾病",
    "看病",
    "生病",
    "病假",
    "病人",
    "患者",
    "症状",
    "症狀",
    "手术",
    "手術",
    "住院",
    "出院",
    "麻醉",
  ],
  ...[
    "疫苗",
    "接种",
    "接種",
    "处方",
    "處方",
    "药房",
    "藥房",
    "药品",
    "藥品",
    "药物",
    "藥物",
    "用药",
    "用藥",
    "服药",
    "服藥",
    "开药",
    "開藥",
    "胰岛素",
    "胰島素",
  ],
  ...[
    "牙科",
    "牙医",
    "牙醫",
    "洗牙",
    "拔牙",
    "种牙",
    "植牙",
    "眼科",
    "验光",
    "驗光",
    "儿科",
    "兒科",
    "妇科",
    "婦科",
    "产检",
    "產檢",
    "怀孕",
    "懷孕",
  ],
  ...[
    "孕妇",
    "孕婦",
    "皮肤科",
    "皮膚科",
    "骨科",
    "骨折",
    "心脏",
    "心臟",
    "肿瘤",
    "腫瘤",
    "癌",
    "化疗",
    "化療",
    "放疗",
    "放療",
    "糖尿病",
    "高血压",
    "高血壓",
  ],
  ...[
    "过敏",
    "過敏",
    "哮喘",
    "抑郁",
    "憂鬱",
    "焦虑症",
    "焦慮症",
    "心理咨询",
    "心理諮詢",
    "精神科",
    "理疗",
    "理療",
    "康复",
    "康復",
    "针灸",
    "針灸",
    "中医",
    "中醫",
  ],
  ...["健康", "透析", "感染", "发烧", "發燒", "X光", "x光", "过敏源", "检验报告", "檢驗報告", "检查报告", "檢查報告"],
  ...["抽血", "补牙", "補牙", "复查", "複查", "就诊", "就診", "B超", "CT检查", "CT檢查", "推拿", "打针", "打針"],
  ...["取药", "取藥", "吃药", "吃藥", "孕"],
];

const escaped = (text: string) => text.replace(/[-\\^$*+?.()|[\]{}]/g, "\\$&");
const word = (text: string) => (text.endsWith("*") ? `${escaped(text.slice(0, -1))}[a-z]*` : escaped(text));
const LATIN = new RegExp(`(?<![a-z])(?:${[...WORDS.trim().split(/\s+/), ...PHRASES].map(word).join("|")})(?![a-z])`);
const HAN = new RegExp(CHINESE.map((text) => escaped(text.toLowerCase())).join("|"));

/** The text as a person sees it, without characters that nobody sees, in small letters: with its accents, and without. */
export function readable(text: string): { wide: string; plain: string } {
  const wide = text
    .normalize("NFKC")
    .replace(/\p{Cf}/gu, "")
    .toLowerCase();
  const plain = wide.normalize("NFD").replace(/\p{M}/gu, "");
  return { wide, plain: plain.replace(/[_\s]+/g, " ") };
}

/** Whether a word of the fixed health vocabulary stands in this text. The text goes nowhere. */
export function namesHealth(text: string): boolean {
  const { wide, plain } = readable(text);
  return LATIN.test(plain) || HAN.test(wide);
}
