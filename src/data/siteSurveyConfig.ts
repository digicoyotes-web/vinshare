export interface SiteSurveyState {
  fields: Record<string, string>;
  customImages: Record<string, string>;
}

export interface SiteSurveyBannerSlot {
  id: string;
  title: string;
  subtitle: string;
  accent: string;
  category: 'hk' | 'tech' | 'club' | 'garden';
  visualKey: string;
}

export interface SiteSurveyEvidenceSlot {
  key: string;
  title: string;
  subtitle: string;
  accent: string;
  visualKey: string;
}

export const SITE_SURVEY_STORAGE_KEY = 'vinshar_site_survey_v2';

export const SURVEY_NAV_SECTIONS = [
  { id: 'sec-1', num: '01', label: 'General Site Info' },
  { id: 'sec-2', num: '02', label: 'HK Services' },
  { id: 'sec-3', num: '03', label: 'Technical – MEP' },
  { id: 'sec-4', num: '04', label: 'Club House Services' },
  { id: 'sec-5', num: '05', label: 'Garden & Landscaping' },
  { id: 'sec-6', num: '06', label: 'Overall Manpower' },
  { id: 'sec-7', num: '07', label: 'Machinery & Tools' },
  { id: 'sec-8', num: '08', label: 'Safety & Compliance' },
  { id: 'sec-9', num: '09', label: 'Key Observations' },
  { id: 'sec-10', num: '10', label: 'Overall Assessment' },
  { id: 'sec-11', num: '11', label: 'Photographic Evidence' },
  { id: 'sec-12', num: '12', label: 'Final Remarks' },
  { id: 'sec-13', num: '13', label: 'Approval & Signatures' },
] as const;

export const GENERAL_INFO_FIELDS = [
  'Client / Society Name',
  'Site Address',
  'Total Area (Sq. Ft.)',
  'No. of Towers / Buildings',
  'No. of Floors',
  'No. of Flats / Units',
  'Total Occupancy',
  'No. of Amenities',
  'Existing Facility Agency',
  'Site Representative',
  'Survey Conducted By',
  'Date of Survey',
] as const;

export const HK_PARAMETERS = [
  'Main entrance and lobby cleaning',
  'Lift cleaning and polishing',
  'Staircase cleaning',
  'Corridor cleaning',
  'Basement cleaning',
  'Common washroom cleaning',
  'Garbage collection and disposal',
  'Dustbin availability',
  'Glass and window cleaning',
  'Parking area cleaning',
  'Cleaning equipment availability',
  'Chemicals and consumables',
  'Manpower deployment',
  'Supervisor availability',
  'Housekeeping checklist maintenance',
] as const;

export const HK_MANPOWER = [
  'HK Manager / Supervisor',
  'Housekeeping Male Staff',
  'Housekeeping Female Staff',
  'Machine Operator',
  'Garbage Handler',
] as const;

export const MEP_SYSTEMS = [
  'Electrical LT Panels',
  'DG Sets',
  'Transformers',
  'Electrical Cabling',
  'Pumps and Motors',
  'Water Supply System',
  'STP Plant',
  'WTP / Water Treatment Plant',
  'HVAC / Air Conditioning',
  'Fire Fighting System',
  'Fire Alarm System',
  'Elevators / Lifts',
  'Plumbing System',
  'CCTV System',
  'Access Control System',
  'Common Area Lighting',
] as const;

export const TECH_MANPOWER = [
  'Technical Manager',
  'Electrical Engineer',
  'Electrician',
  'Plumber',
  'HVAC Technician',
  'Pump Operator',
  'DG Operator',
  'Fire & Safety Technician',
] as const;

export const TECH_DOCS = [
  'Equipment inventory',
  'Preventive maintenance schedule',
  'Breakdown maintenance records',
  'Electrical inspection reports',
  'DG service records',
  'Fire safety certificates and records',
  'Lift maintenance contracts',
  'STP / WTP testing reports',
  'Equipment AMC details',
] as const;

export const CLUB_PARAMETERS = [
  'Clubhouse reception',
  'Gymnasium',
  'Swimming pool',
  'Indoor games area',
  'Multipurpose hall',
  'Changing rooms',
  'Clubhouse washrooms',
  'Furniture and fixtures',
  'Sports equipment',
  'Pool water quality',
  'Clubhouse housekeeping',
  'Booking and visitor register',
  'Safety and emergency arrangements',
  'Asset maintenance records',
] as const;

export const CLUB_MANPOWER = [
  'Clubhouse Manager',
  'Receptionist',
  'Gym Trainer',
  'Swimming Pool Attendant',
  'Housekeeping Staff',
  'Lifeguard (if applicable)',
] as const;

export const GARDEN_PARAMETERS = [
  'Total garden area',
  'Lawn condition',
  'Trees and plants condition',
  'Flower beds',
  'Hedge trimming',
  'Tree pruning',
  'Irrigation system',
  'Drip irrigation',
  'Garden lighting',
  'Pest control',
  'Fertilizer and manure',
  'Garden waste disposal',
  'Gardening equipment',
  'Seasonal plantation',
] as const;

export const GARDEN_MANPOWER = [
  'Garden Supervisor',
  'Mali / Gardener',
  'Landscaping Technician',
  'Irrigation Operator',
] as const;

export const EQUIPMENT_LIST = [
  { dept: 'HK', item: 'Single Disc Machine' },
  { dept: 'HK', item: 'Scrubber Dryer' },
  { dept: 'HK', item: 'Vacuum Cleaner' },
  { dept: 'HK', item: 'Housekeeping Trolley' },
  { dept: 'HK', item: 'Cleaning Chemicals' },
  { dept: 'Technical', item: 'Electrical Tools' },
  { dept: 'Technical', item: 'Plumbing Tools' },
  { dept: 'Technical', item: 'Safety Equipment' },
  { dept: 'Club House', item: 'Gym Equipment' },
  { dept: 'Club House', item: 'Pool Testing Kit' },
  { dept: 'Garden', item: 'Lawn Mower' },
  { dept: 'Garden', item: 'Grass Cutter' },
  { dept: 'Garden', item: 'Gardening Tools' },
  { dept: 'Garden', item: 'Water Hose' },
] as const;

export const SAFETY_PARAMS = [
  'Fire NOC / Fire Compliance Records',
  'First Aid Kit',
  'PPE Availability',
  'Staff ID Cards and Uniforms',
  'Attendance Register',
  'Employee Police Verification',
  'Statutory Labour Documents',
  'ESI / PF Compliance (as applicable)',
  'Accident Register',
  'Emergency Contact List',
  'Safety Training Records',
  'Waste Disposal Records',
] as const;

export const OBSERVATION_DEPTS = ['HK', 'Technical', 'Club House', 'Garden', 'Safety'] as const;

export const ASSESSMENT_DEPTS = [
  { key: 'hk', label: 'Housekeeping' },
  { key: 'tech', label: 'Technical Services' },
  { key: 'club', label: 'Club House' },
  { key: 'garden', label: 'Garden Services' },
  { key: 'safety', label: 'Safety & Compliance' },
] as const;

export const SECTION_BANNERS: Record<'hk' | 'tech' | 'club' | 'garden', SiteSurveyBannerSlot[]> = {
  hk: [
    {
      id: 'banner-hk-1',
      title: 'Main Entrance & Lobby Housekeeping',
      subtitle: 'Marble crystallization · Glass facade · Reception desk',
      accent: '#2463EB',
      category: 'hk',
      visualKey: 'lobby',
    },
    {
      id: 'banner-hk-2',
      title: 'Floor Care, Sanitization & Common Areas',
      subtitle: 'Mechanized scrubbing · Corridors · Lift lobbies',
      accent: '#0EA5E9',
      category: 'hk',
      visualKey: 'floor',
    },
    {
      id: 'banner-hk-3',
      title: 'Common Washroom Hygiene Standards',
      subtitle: 'Odour control · Consumable stock · Hourly checklists',
      accent: '#14B8A6',
      category: 'hk',
      visualKey: 'washroom',
    },
  ],
  tech: [
    {
      id: 'banner-tech-1',
      title: 'Electrical LT Panels & Distribution',
      subtitle: 'Busbar thermography · Earthing · Capacitor banks',
      accent: '#F59E0B',
      category: 'tech',
      visualKey: 'panels',
    },
    {
      id: 'banner-tech-2',
      title: 'HVAC, Pumps & Mechanical Systems',
      subtitle: 'Chillers · AHUs · Booster pumps · Preventive logs',
      accent: '#2563EB',
      category: 'tech',
      visualKey: 'hvac',
    },
    {
      id: 'banner-tech-3',
      title: 'Pump Room, STP/WTP & Fire Systems',
      subtitle: 'Hydrant pressure · Jockey pumps · Effluent testing',
      accent: '#DC2626',
      category: 'tech',
      visualKey: 'stp',
    },
  ],
  club: [
    {
      id: 'banner-club-1',
      title: 'Clubhouse Reception & Lounge',
      subtitle: 'Guest register · Furniture upkeep · Ambience',
      accent: '#8E0D0D',
      category: 'club',
      visualKey: 'lounge',
    },
    {
      id: 'banner-club-2',
      title: 'Gymnasium & Fitness Equipment',
      subtitle: 'Treadmill AMC · Sanitization · Certified trainer',
      accent: '#14263D',
      category: 'club',
      visualKey: 'gym',
    },
    {
      id: 'banner-club-3',
      title: 'Swimming Pool & Deck Maintenance',
      subtitle: 'pH / Chlorine log · Filtration · Lifeguard safety',
      accent: '#0284C7',
      category: 'club',
      visualKey: 'pool',
    },
  ],
  garden: [
    {
      id: 'banner-garden-1',
      title: 'Landscaped Lawns & Walkways',
      subtitle: 'Turf density · Podium pathways · Drainage',
      accent: '#16A34A',
      category: 'garden',
      visualKey: 'lawn',
    },
    {
      id: 'banner-garden-2',
      title: 'Seasonal Plantation & Hedge Trimming',
      subtitle: 'Ornamental beds · Canopy pruning · Mulching',
      accent: '#65A30D',
      category: 'garden',
      visualKey: 'hedges',
    },
    {
      id: 'banner-garden-3',
      title: 'Turf Care & Irrigation Management',
      subtitle: 'Drip emitters · Sprinkler timers · Organic manure',
      accent: '#059669',
      category: 'garden',
      visualKey: 'irrigation',
    },
  ],
};

export const EVIDENCE_SLOTS: SiteSurveyEvidenceSlot[] = [
  {
    key: 'lobby',
    title: 'Main entrance and lobby',
    subtitle: 'Architectural foyer & reception audit',
    accent: '#2463EB',
    visualKey: 'lobby',
  },
  {
    key: 'hkEquip',
    title: 'Housekeeping equipment and cleaning conditions',
    subtitle: 'Scrubbers, trolleys & chemical store',
    accent: '#0EA5E9',
    visualKey: 'floor',
  },
  {
    key: 'panels',
    title: 'Electrical panels and pump rooms',
    subtitle: 'LT distribution & earthing compliance',
    accent: '#F59E0B',
    visualKey: 'panels',
  },
  {
    key: 'dgStp',
    title: 'DG and STP/WTP installations',
    subtitle: 'Backup power & water treatment plants',
    accent: '#DC2626',
    visualKey: 'stp',
  },
  {
    key: 'clubGym',
    title: 'Clubhouse and gymnasium',
    subtitle: 'Lounge, fitness studio & indoor games',
    accent: '#8E0D0D',
    visualKey: 'gym',
  },
  {
    key: 'pool',
    title: 'Swimming pool',
    subtitle: 'Deck safety, water clarity & filtration',
    accent: '#0284C7',
    visualKey: 'pool',
  },
  {
    key: 'garden',
    title: 'Garden and landscaping',
    subtitle: 'Lawns, hedges & drip irrigation lines',
    accent: '#16A34A',
    visualKey: 'lawn',
  },
  {
    key: 'safety',
    title: 'Safety and compliance deficiencies',
    subtitle: 'Fire hydrants, PPE & statutory signage',
    accent: '#B91C1C',
    visualKey: 'safety',
  },
];

export const INSPECTION_STATUS_OPTIONS = [
  'Good',
  'Satisfactory',
  'Needs Improvement',
  'Critical',
  'N/A',
] as const;

export const MEP_CONDITION_OPTIONS = [
  'Good',
  'Fair',
  'Poor',
  'Non-Functional',
  'N/A',
] as const;

export const TECH_DOC_OPTIONS = ['Available', 'Partial', 'Not Available', 'N/A'] as const;

export const SAFETY_AVAIL_OPTIONS = ['Yes', 'No', 'Partial', 'N/A'] as const;

export const PRIORITY_OPTIONS = ['High', 'Medium', 'Low'] as const;

export function getDefaultSurveyFields(): Record<string, string> {
  return {
    'meta.preparedBy': 'Vinshar Integrated Services Pvt. Ltd.',
    'meta.location': 'Thane, Maharashtra',
    'meta.surveyDate': new Date().toISOString().split('T')[0],
  };
}

export function buildSampleSiteSurveyState(): SiteSurveyState {
  const today = new Date().toISOString().split('T')[0];
  return {
    fields: {
      'meta.preparedBy': 'Vinshar Integrated Services Pvt. Ltd.',
      'meta.location': 'Thane, Maharashtra',
      'meta.surveyDate': today,
      'meta.clientProject': 'Hiranandani Meadows CHS Ltd.',
      'meta.refNo': 'VIS/SSR/2025/042',
      'general.f0': 'Hiranandani Meadows Co-op Housing Society',
      'general.f1': 'Pokhran Road No. 2, Thane West, Maharashtra 400610',
      'general.f2': '4,85,000 Sq. Ft.',
      'general.f3': '6 Towers',
      'general.f4': 'G + 22 Floors',
      'general.f5': '528 Flats',
      'general.f6': 'Approx. 2,100 Residents',
      'general.f7': 'Clubhouse, Pool, Gym, Landscaped Podium, STP, DG',
      'general.f8': 'ABC Facility Solutions',
      'general.f9': 'Mr. Rajesh Kulkarni (Estate Manager)',
      'general.f10': 'Vinshar Technical & Operations Audit Team',
      'general.f11': today,
      'hk.obs.0': 'Marble flooring requires periodic crystallization',
      'hk.status.0': 'Satisfactory',
      'hk.obs.1': 'SS polishing needed in Tower B & D passenger lifts',
      'hk.status.1': 'Needs Improvement',
      'hk.obs.5': 'Common washroom odour control & checklist missing',
      'hk.status.5': 'Needs Improvement',
      'mep.qty.0': '4 Panels',
      'mep.cond.0': 'Fair',
      'mep.rem.0': 'Annual thermography overdue by 4 months',
      'mep.qty.1': '2 x 500 kVA',
      'mep.cond.1': 'Good',
      'mep.rem.1': 'B-check completed; battery health nominal',
      'mep.qty.6': '1 x 250 KLD',
      'mep.cond.6': 'Fair',
      'mep.rem.6': 'Blower belt tension requires adjustment',
      'mep.qty.9': '6 Risers',
      'mep.cond.9': 'Poor',
      'mep.rem.9': 'Hydrant pressure gauge faulty on Tower C terrace',
      'techDocs.0': 'Available',
      'techDocs.1': 'Partial',
      'techDocs.2': 'Available',
      'techDocs.3': 'Not Available',
      'techDocs.4': 'Available',
      'techDocs.5': 'Partial',
      'techDocs.6': 'Available',
      'techDocs.7': 'Partial',
      'techDocs.8': 'Available',
      'club.obs.1': '2 treadmills awaiting belt replacement under AMC',
      'club.status.1': 'Satisfactory',
      'club.obs.2': 'Water clarity good; dedicated peak-hour lifeguard absent',
      'club.status.2': 'Needs Improvement',
      'garden.obs.1': 'Podium lawn healthy; east boundary patch needs aeration',
      'garden.status.1': 'Good',
      'garden.obs.7': 'Drip nozzles clogged along Sector B planter wall',
      'garden.status.7': 'Needs Improvement',
      'mp.hk.ex.0': '1',
      'mp.hk.req.0': '2',
      'mp.hk.ex.1': '10',
      'mp.hk.req.1': '12',
      'mp.hk.ex.2': '4',
      'mp.hk.req.2': '6',
      'mp.hk.ex.3': '1',
      'mp.hk.req.3': '2',
      'mp.hk.ex.4': '2',
      'mp.hk.req.4': '3',
      'mp.tech.ex.0': '1',
      'mp.tech.req.0': '1',
      'mp.tech.ex.1': '1',
      'mp.tech.req.1': '1',
      'mp.tech.ex.2': '3',
      'mp.tech.req.2': '4',
      'mp.tech.ex.3': '2',
      'mp.tech.req.3': '3',
      'mp.tech.ex.4': '1',
      'mp.tech.req.4': '1',
      'mp.tech.ex.5': '2',
      'mp.tech.req.5': '2',
      'mp.tech.ex.6': '1',
      'mp.tech.req.6': '2',
      'mp.tech.ex.7': '1',
      'mp.tech.req.7': '2',
      'mp.club.ex.0': '1',
      'mp.club.req.0': '1',
      'mp.club.ex.1': '1',
      'mp.club.req.1': '1',
      'mp.club.ex.2': '1',
      'mp.club.req.2': '2',
      'mp.club.ex.3': '1',
      'mp.club.req.3': '1',
      'mp.club.ex.4': '2',
      'mp.club.req.4': '2',
      'mp.club.ex.5': '0',
      'mp.club.req.5': '1',
      'mp.garden.ex.0': '1',
      'mp.garden.req.0': '1',
      'mp.garden.ex.1': '4',
      'mp.garden.req.1': '6',
      'mp.garden.ex.2': '0',
      'mp.garden.req.2': '1',
      'mp.garden.ex.3': '1',
      'mp.garden.req.3': '1',
      'equip.ex.0': '1',
      'equip.req.0': '2',
      'equip.ex.1': '0',
      'equip.req.1': '1',
      'equip.ex.2': '2',
      'equip.req.2': '4',
      'equip.ex.10': '1',
      'equip.req.10': '2',
      'safety.avail.0': 'Yes',
      'safety.avail.1': 'Yes',
      'safety.avail.2': 'Partial',
      'safety.avail.3': 'Yes',
      'safety.avail.4': 'Yes',
      'safety.avail.5': 'No',
      'safety.avail.6': 'Yes',
      'safety.avail.7': 'Yes',
      'safety.avail.8': 'Yes',
      'safety.avail.9': 'Yes',
      'safety.avail.10': 'Partial',
      'safety.avail.11': 'Yes',
      'obs.gap.0': 'Shortage of mechanized floor scrubbers & night shift HK staff',
      'obs.act.0': 'Deploy 1 Scrubber Dryer + 5 additional HK personnel',
      'obs.prio.0': 'High',
      'obs.gap.1': 'LT Panel thermography overdue; Fire hydrant pressure gauge faulty',
      'obs.act.1': 'Schedule thermal audit & replace damaged gauges immediately',
      'obs.prio.1': 'High',
      'obs.gap.2': 'Dedicated certified lifeguard missing during peak pool hours',
      'obs.act.2': 'Deploy 1 certified lifeguard for morning & evening shifts',
      'obs.prio.2': 'High',
      'obs.gap.3': 'Drip irrigation nozzles clogged in Sector B lawn',
      'obs.act.3': 'Flush drip lines and add 2 gardeners for seasonal pruning',
      'obs.prio.3': 'Medium',
      'obs.gap.4': 'Police verification pending for 4 contractual staff',
      'obs.act.4': 'Complete police verification & conduct monthly safety drill',
      'obs.prio.4': 'High',
      'score.hk': '74',
      'score.tech': '80',
      'score.club': '82',
      'score.garden': '78',
      'score.safety': '68',
      'remarks.overall':
        'Premises are structurally well-maintained; however, mechanized housekeeping, preventive MEP documentation, and statutory safety compliance require structured intervention.',
      'remarks.challenges':
        'Understaffed shift coverage in Housekeeping and absence of a dedicated Lifeguard at the swimming pool.',
      'remarks.immediate':
        'Rectify fire hydrant pressure gauges, complete staff police verification, and deploy scrubber dryer for podium/lobby marble.',
      'remarks.manpower':
        'Additional 7 HK staff, 4 Technical staff, 2 Club House staff (including Lifeguard), and 3 Garden staff recommended.',
      'remarks.proposed':
        "Transition to Vinshar's digitized checklist SOPs, preventive maintenance calendar, and quarterly internal safety audits.",
      'sig.preparedName': 'Amit Deshmukh',
      'sig.preparedDesig': 'Senior Operations Manager',
      'sig.verifiedName': 'Suresh Nair',
      'sig.verifiedDesig': 'VP – Facility Operations',
      'sig.clientName': 'Rajesh Kulkarni',
      'sig.clientDesig': 'Estate Manager, CHS',
    },
    customImages: {},
  };
}

export function getScoreRating(score: number): {
  label: string;
  textClass: string;
  barColor: string;
} {
  if (score >= 90) {
    return { label: 'Excellent', textClass: 'text-emerald-700', barColor: '#16A34A' };
  }
  if (score >= 75) {
    return { label: 'Good', textClass: 'text-[#2463EB]', barColor: '#2463EB' };
  }
  if (score >= 60) {
    return { label: 'Satisfactory', textClass: 'text-amber-700', barColor: '#D97706' };
  }
  return { label: 'Improvement Required', textClass: 'text-rose-700', barColor: '#DC2626' };
}

export function getStatusToneClass(val: string): string {
  if (['Good', 'Available', 'Yes', 'Low'].includes(val)) {
    return 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold';
  }
  if (['Satisfactory', 'Fair'].includes(val)) {
    return 'bg-blue-50 border-blue-300 text-blue-900 font-semibold';
  }
  if (['Needs Improvement', 'Poor', 'Partial', 'Medium'].includes(val)) {
    return 'bg-amber-50 border-amber-300 text-amber-900 font-semibold';
  }
  if (['Critical', 'Non-Functional', 'Not Available', 'No', 'High'].includes(val)) {
    return 'bg-rose-50 border-rose-300 text-rose-900 font-semibold';
  }
  return 'bg-white border-slate-300 text-[#14263D]';
}

export function buildFacilitySvgPlaceholder(
  title: string,
  subtitle: string,
  accent: string,
  visualKey: string
): string {
  const esc = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const motifMap: Record<string, string> = {
    lobby:
      '<rect x="64" y="56" width="128" height="168" rx="6" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="2"/><line x1="128" y1="56" x2="128" y2="224" stroke="rgba(255,255,255,0.18)" stroke-width="2"/><rect x="216" y="96" width="160" height="128" rx="6" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="2"/><circle cx="510" cy="112" r="46" fill="none" stroke="rgba(169,214,0,0.35)" stroke-width="2"/>',
    floor:
      '<path d="M50 220 L180 120 L590 120 L460 220 Z" fill="none" stroke="rgba(255,255,255,0.2)" stroke-width="2"/><line x1="115" y1="170" x2="525" y2="170" stroke="rgba(255,255,255,0.14)" stroke-width="1.5"/><line x1="250" y1="120" x2="155" y2="220" stroke="rgba(255,255,255,0.14)" stroke-width="1.5"/><line x1="390" y1="120" x2="295" y2="220" stroke="rgba(255,255,255,0.14)" stroke-width="1.5"/>',
    washroom:
      '<rect x="72" y="70" width="96" height="120" rx="10" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="2"/><rect x="196" y="70" width="96" height="120" rx="10" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="2"/><circle cx="490" cy="128" r="42" fill="none" stroke="rgba(20,184,166,0.4)" stroke-width="2"/>',
    panels:
      '<rect x="64" y="62" width="180" height="156" rx="6" fill="none" stroke="rgba(255,255,255,0.24)" stroke-width="2"/><rect x="84" y="84" width="60" height="44" rx="4" fill="none" stroke="rgba(245,158,11,0.55)" stroke-width="2"/><rect x="164" y="84" width="60" height="44" rx="4" fill="none" stroke="rgba(169,214,0,0.45)" stroke-width="2"/><path d="M468 78 L442 134 L478 134 L456 188" fill="none" stroke="rgba(245,158,11,0.7)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
    hvac:
      '<circle cx="150" cy="140" r="56" fill="none" stroke="rgba(255,255,255,0.24)" stroke-width="2"/><circle cx="150" cy="140" r="24" fill="none" stroke="rgba(169,214,0,0.5)" stroke-width="2"/><path d="M230 112 H540 M230 140 H540 M230 168 H540" stroke="rgba(255,255,255,0.18)" stroke-width="2" stroke-dasharray="8 8"/>',
    stp:
      '<rect x="68" y="88" width="136" height="120" rx="8" fill="none" stroke="rgba(255,255,255,0.24)" stroke-width="2"/><rect x="236" y="88" width="136" height="120" rx="8" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="2"/><path d="M74 156 Q104 140 136 156 T198 156" fill="none" stroke="rgba(56,189,248,0.55)" stroke-width="2.5"/><path d="M242 156 Q272 140 304 156 T366 156" fill="none" stroke="rgba(169,214,0,0.5)" stroke-width="2.5"/>',
    lounge:
      '<rect x="68" y="128" width="210" height="72" rx="14" fill="none" stroke="rgba(255,255,255,0.24)" stroke-width="2"/><rect x="92" y="96" width="162" height="32" rx="8" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="2"/><circle cx="496" cy="116" r="42" fill="none" stroke="rgba(245,158,11,0.45)" stroke-width="2"/>',
    gym:
      '<line x1="90" y1="142" x2="290" y2="142" stroke="rgba(255,255,255,0.28)" stroke-width="4"/><rect x="74" y="108" width="18" height="68" rx="4" fill="none" stroke="rgba(169,214,0,0.6)" stroke-width="2.5"/><rect x="288" y="108" width="18" height="68" rx="4" fill="none" stroke="rgba(169,214,0,0.6)" stroke-width="2.5"/><circle cx="486" cy="142" r="46" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="2"/>',
    pool:
      '<rect x="64" y="76" width="472" height="136" rx="16" fill="none" stroke="rgba(56,189,248,0.4)" stroke-width="2"/><path d="M90 124 Q140 106 190 124 T290 124 T390 124 T490 124" fill="none" stroke="rgba(56,189,248,0.55)" stroke-width="2.5"/><path d="M90 162 Q140 144 190 162 T290 162 T390 162 T490 162" fill="none" stroke="rgba(255,255,255,0.2)" stroke-width="2"/>',
    lawn:
      '<path d="M56 212 Q180 124 316 176 T564 140" fill="none" stroke="rgba(169,214,0,0.55)" stroke-width="2.5"/><circle cx="148" cy="118" r="34" fill="none" stroke="rgba(34,197,94,0.45)" stroke-width="2"/><circle cx="204" cy="108" r="24" fill="none" stroke="rgba(169,214,0,0.35)" stroke-width="2"/>',
    hedges:
      '<path d="M64 196 Q114 118 164 196 Q214 118 264 196 Q314 118 364 196" fill="none" stroke="rgba(169,214,0,0.5)" stroke-width="2.5"/><circle cx="494" cy="126" r="38" fill="none" stroke="rgba(255,255,255,0.2)" stroke-width="2"/>',
    irrigation:
      '<line x1="64" y1="186" x2="536" y2="186" stroke="rgba(56,189,248,0.45)" stroke-width="2.5"/><path d="M140 186 Q140 120 96 96 M140 186 Q140 120 184 96 M320 186 Q320 120 276 96 M320 186 Q320 120 364 96" fill="none" stroke="rgba(169,214,0,0.45)" stroke-width="2" stroke-dasharray="4 4"/>',
    safety:
      '<path d="M148 70 L218 98 V148 C218 188 186 214 148 228 C110 214 78 188 78 148 V98 Z" fill="none" stroke="rgba(248,113,113,0.6)" stroke-width="2.5"/><path d="M126 146 L142 162 L176 126" fill="none" stroke="rgba(169,214,0,0.75)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
  };

  const motif = motifMap[visualKey] || motifMap.lobby;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 360">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#14263D"/>
        <stop offset="100%" stop-color="#243852"/>
      </linearGradient>
    </defs>
    <rect width="600" height="360" fill="url(#bg)"/>
    <rect x="0" y="0" width="600" height="5" fill="${accent}"/>
    <g opacity="0.9">${motif}</g>
    <rect x="24" y="24" width="552" height="312" rx="12" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="1.5"/>
    <text x="42" y="286" fill="#FFFFFF" font-family="system-ui, -apple-system, sans-serif" font-size="20" font-weight="700">${esc(title)}</text>
    <text x="42" y="314" fill="#CBD5E1" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="500">${esc(subtitle)}</text>
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}
