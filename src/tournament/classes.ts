export const SCHOOL_GRADES = ['5', '6', '7', '8'] as const;

// 28 letters (7x4 grid) covering all Turkish middle-school & İmam Hatip sections including T
export const SCHOOL_SECTIONS = [
  'A', 'B', 'C', 'Ç', 'D', 'E', 'F',
  'G', 'H', 'I', 'İ', 'J', 'K', 'L',
  'M', 'N', 'O', 'Ö', 'P', 'R', 'S',
  'Ş', 'T', 'U', 'Ü', 'V', 'Y', 'Z',
] as const;

export type SchoolType = 'ortaokul' | 'imamhatip';

export function formatSubeLabel(
  grade: string,
  section: string,
  schoolType: SchoolType
): string {
  return schoolType === 'imamhatip'
    ? `${grade}-${section} İH`
    : `${grade}-${section}`;
}

export const ALL_STANDARD_SUBES: string[] = SCHOOL_GRADES.flatMap((g) =>
  SCHOOL_SECTIONS.map((s) => formatSubeLabel(g, s, 'ortaokul'))
);

export const ALL_IMAM_HATIP_SUBES: string[] = SCHOOL_GRADES.flatMap((g) =>
  SCHOOL_SECTIONS.map((s) => formatSubeLabel(g, s, 'imamhatip'))
);
