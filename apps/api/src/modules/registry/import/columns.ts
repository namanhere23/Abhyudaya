/** Import template columns (FR-REG-09). Keys are stable; the Hindi label is also accepted as a header. */
export interface ColumnDef {
  key: string;
  en: string;
  hi: string;
  required?: boolean;
  help: string;
  helpHi: string;
}

export const IMPORT_KINDS = ['athletes', 'guardians', 'enrolments', 'coaches', 'squads', 'results'] as const;
export type ImportKind = (typeof IMPORT_KINDS)[number];

const c = (
  key: string,
  en: string,
  hi: string,
  help: string,
  helpHi: string,
  required = false,
): ColumnDef => ({ key, en, hi, required, help, helpHi });

const DATE_HELP = ['Date like 14-03-2011', '14-03-2011 जैसी तिथि'] as const;
const INST_HELP = ['Institution ID, e.g. UPI-0007-5', 'संस्थान आईडी, जैसे UPI-0007-5'] as const;
const SPORT_HELP = ['Sport code, e.g. ATHLETICS', 'खेल कोड, जैसे ATHLETICS'] as const;
const YESNO = ['yes or no', 'हाँ या नहीं'] as const;

export const COLUMNS: Record<ImportKind, ColumnDef[]> = {
  athletes: [
    c(
      'name_en',
      'Name (English)',
      'नाम (अंग्रेज़ी)',
      'Full name in English letters',
      'अंग्रेज़ी अक्षरों में पूरा नाम',
      true,
    ),
    c('name_hi', 'Name (Hindi)', 'नाम (हिंदी)', 'Full name in Devanagari', 'देवनागरी में पूरा नाम'),
    c('date_of_birth', 'Date of birth', 'जन्म तिथि', ...DATE_HELP, true),
    c('sex', 'Sex', 'लिंग', 'M, F or X', 'M, F या X', true),
    c('institution_id', 'Institution ID', 'संस्थान आईडी', ...INST_HELP, true),
    c('sport_code', 'Sport', 'खेल', ...SPORT_HELP, true),
    c('squad', 'Squad', 'स्क्वाड', 'Squad name at the institution', 'संस्थान में स्क्वाड का नाम'),
    c('residential', 'Residential', 'आवासीय', ...YESNO),
    c('enrolled_on', 'Enrolled on', 'नामांकन तिथि', ...DATE_HELP),
    c('phone', 'Mobile', 'मोबाइल', "Athlete's own mobile (adults)", 'खिलाड़ी का अपना मोबाइल (वयस्क)'),
    c('email', 'Email', 'ईमेल', 'Optional', 'वैकल्पिक'),
    c(
      'home_district_lgd',
      'Home district LGD code',
      'गृह जिला एलजीडी कोड',
      'LGD code of the home district',
      'गृह जिले का एलजीडी कोड',
    ),
    c('para_classification', 'Para classification', 'पैरा वर्गीकरण', 'Optional', 'वैकल्पिक'),
    c('school', 'School', 'विद्यालय', 'Optional', 'वैकल्पिक'),
    c('class', 'Class', 'कक्षा', 'Optional', 'वैकल्पिक'),
    c(
      'guardian_name',
      'Guardian name',
      'अभिभावक का नाम',
      'Required for athletes under 18',
      '18 वर्ष से कम के खिलाड़ियों के लिए आवश्यक',
    ),
    c(
      'guardian_relationship',
      'Guardian relationship',
      'अभिभावक से संबंध',
      'father, mother, …',
      'पिता, माता, …',
    ),
    c('guardian_phone', 'Guardian mobile', 'अभिभावक मोबाइल', '10-digit mobile', '10 अंकों का मोबाइल'),
    c('khelo_india_id', 'Khelo India ID', 'खेलो इंडिया आईडी', 'Optional', 'वैकल्पिक'),
    c('kirti_id', 'KIRTI ID', 'कीर्ति आईडी', 'Optional', 'वैकल्पिक'),
    c('nsrs_id', 'NSRS ID', 'एनएसआरएस आईडी', 'Optional', 'वैकल्पिक'),
    c('apaar_id', 'APAAR ID', 'अपार आईडी', 'Optional', 'वैकल्पिक'),
  ],
  guardians: [
    c(
      'athlete_id',
      'Athlete ID',
      'खिलाड़ी आईडी',
      'State Athlete ID, e.g. UPA-26-000123-7',
      'राज्य खिलाड़ी आईडी',
      true,
    ),
    c('name', 'Guardian name', 'अभिभावक का नाम', 'Full name', 'पूरा नाम', true),
    c('name_hi', 'Guardian name (Hindi)', 'अभिभावक का नाम (हिंदी)', 'Optional', 'वैकल्पिक'),
    c('relationship', 'Relationship', 'संबंध', 'father, mother, …', 'पिता, माता, …', true),
    c('phone', 'Mobile', 'मोबाइल', '10-digit mobile', '10 अंकों का मोबाइल', true),
    c('primary', 'Primary contact', 'मुख्य संपर्क', ...YESNO),
  ],
  enrolments: [
    c('athlete_id', 'Athlete ID', 'खिलाड़ी आईडी', 'State Athlete ID', 'राज्य खिलाड़ी आईडी', true),
    c('institution_id', 'Institution ID', 'संस्थान आईडी', ...INST_HELP, true),
    c('sport_code', 'Sport', 'खेल', ...SPORT_HELP, true),
    c('squad', 'Squad', 'स्क्वाड', 'Squad name at the institution', 'संस्थान में स्क्वाड का नाम'),
    c('start_on', 'Start date', 'आरंभ तिथि', ...DATE_HELP, true),
    c('primary', 'Primary', 'मुख्य', `${YESNO[0]} (default yes)`, `${YESNO[1]} (डिफ़ॉल्ट हाँ)`),
    c('residential', 'Residential', 'आवासीय', ...YESNO),
  ],
  coaches: [
    c('name_en', 'Name (English)', 'नाम (अंग्रेज़ी)', 'Full name', 'पूरा नाम', true),
    c('name_hi', 'Name (Hindi)', 'नाम (हिंदी)', 'Optional', 'वैकल्पिक'),
    c('phone', 'Mobile', 'मोबाइल', '10-digit mobile', '10 अंकों का मोबाइल', true),
    c('email', 'Email', 'ईमेल', 'Optional', 'वैकल्पिक'),
    c('sex', 'Sex', 'लिंग', 'M, F or X', 'M, F या X', true),
    c('date_of_birth', 'Date of birth', 'जन्म तिथि', ...DATE_HELP),
    c(
      'employment_type',
      'Employment',
      'नियोजन',
      'regular, contractual or part_time',
      'regular, contractual या part_time',
      true,
    ),
    c('experience_years', 'Experience (years)', 'अनुभव (वर्ष)', 'Whole years', 'पूर्ण वर्ष'),
    c('institution_id', 'Institution ID', 'संस्थान आईडी', ...INST_HELP, true),
    c('sport_codes', 'Sports', 'खेल', 'Sport codes separated by ;', '; से अलग खेल कोड', true),
    c('qualification', 'Qualification', 'योग्यता', 'e.g. NIS Diploma', 'जैसे एनआईएस डिप्लोमा'),
    c('qualification_year', 'Qualification year', 'योग्यता वर्ष', 'e.g. 2015', 'जैसे 2015'),
    c('qualification_issuer', 'Issued by', 'जारीकर्ता', 'e.g. NIS Patiala', 'जैसे एनआईएस पटियाला'),
    c('create_login', 'Create sign-in', 'साइन-इन बनाएँ', ...YESNO),
  ],
  squads: [
    c('institution_id', 'Institution ID', 'संस्थान आईडी', ...INST_HELP, true),
    c('sport_code', 'Sport', 'खेल', ...SPORT_HELP, true),
    c(
      'name',
      'Squad name',
      'स्क्वाड नाम',
      'Unique within the institution and sport',
      'संस्थान और खेल में अद्वितीय',
      true,
    ),
    c('age_band', 'Age band', 'आयु वर्ग', 'e.g. U14', 'जैसे U14'),
    c('coach_ids', 'Coach IDs', 'प्रशिक्षक आईडी', 'Coach IDs separated by ;', '; से अलग प्रशिक्षक आईडी'),
    c(
      'timetable',
      'Timetable',
      'समय-सारणी',
      'e.g. Mon 06:00 90; Wed 06:00 90',
      'जैसे Mon 06:00 90; Wed 06:00 90',
    ),
  ],
  results: [
    c(
      'athlete_id',
      'State Athlete ID',
      'राज्य खिलाड़ी आईडी',
      'e.g. UPA-26-000001-1',
      'जैसे UPA-26-000001-1',
      true,
    ),
    c('test_code', 'Test', 'परीक्षण', 'Test code, e.g. SPRINT_30M', 'परीक्षण कोड, जैसे SPRINT_30M', true),
    c('measured_on', 'Tested on', 'परीक्षण तिथि', ...DATE_HELP, true),
    c(
      'attempts',
      'Attempts',
      'प्रयास',
      'One value, or each attempt separated by ; (e.g. 5.21; 5.08)',
      'एक मान, या हर प्रयास ; से अलग (जैसे 5.21; 5.08)',
    ),
    c(
      'method',
      'Method',
      'विधि',
      'manual, hand_timed, electronic or video',
      'manual, hand_timed, electronic या video',
    ),
    c('status', 'Status', 'स्थिति', 'valid, absent, injured or invalid', 'valid, absent, injured या invalid'),
    c('status_reason', 'Reason', 'कारण', 'Required for injured or invalid', 'injured या invalid के लिए आवश्यक'),
  ],
};
