export interface Kilavuz {
  baslik: string;
  url: string;
}

export interface Enstitu {
  ad: string;
  url: string;
  tez_yazim_kilavuzu: Kilavuz[];
}

export interface University {
  ad: string;
  sehir: string;
  tur: string;
  kurulus: string;
  website: string;
  enstituler: Enstitu[];
  hata: string | null;
}

export interface UniversitiesData {
  kaynak: string[];
  olusturma_tarihi: string;
  universite_sayisi: number;
  universiteler: University[];
}

export interface Rules {
  citationStyle: string;
  fontFamily: string;
  fontSize: number;
  lineSpacing: number;
  marginCm: number;
  justified: boolean;
  twoColumn: boolean;
  columnGapCm: number;
  headingNumbering: boolean;
  pageNumbers: boolean;
  lineNumbers: boolean;
  bilingualAbstract: boolean;
  abstractWordLimit: number;
  keywordMin: number;
  keywordMax: number;
  sectionOrder: string[];
  requiresCoverLetter: boolean;
  requiresHighlights: boolean;
  requiresAuthorConfirmation: boolean;
  requiresGraphicalAbstract: boolean;
  specialFormat: string;
  submissionNotes: string;
  pageSize: string;
  referenceStyle: string;
  _disciplineDefault: string;
  _disciplineDefaultAt: string;
}

export interface RulesResponse {
  rules: Rules;
}
