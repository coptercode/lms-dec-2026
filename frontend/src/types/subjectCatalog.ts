export interface GradeLevelItem {
  id: string;
  boardId: string;
  gradeNumber: number;
  name: string;
}

export interface BoardWithGrades {
  id: string;
  name: string;
  code: string;
  description: string | null;
  isActive: boolean;
  grades: GradeLevelItem[];
}

export interface SubjectCatalogEntry {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
  isShared: boolean;
  createdAt: string;
  updatedAt: string;
  _count?: {
    subjects: number;
  };
}

export interface SubjectOffering {
  id: string;
  gradeLevelId: string;
  schoolId: string | null;
  catalogId: string | null;
  name: string;
  code: string;
  description: string | null;
  curriculumVersion: string;
  isActive: boolean;
  isArchived: boolean;
  gradeLevel: {
    id: string;
    gradeNumber: number;
    name: string;
    board: {
      id: string;
      code: string;
      name: string;
      isActive: boolean;
    };
  };
  schoolConfigs?: Array<{
    isActive: boolean;
    assignedAt: string;
  }>;
}

export interface SubjectCatalogDetail extends SubjectCatalogEntry {
  subjects: SubjectOffering[];
}

export interface SchoolSubjectItem {
  id: string;
  gradeLevelId: string;
  schoolId: string | null;
  catalogId: string | null;
  name: string;
  code: string;
  description: string | null;
  curriculumVersion: string;
  isActive: boolean;
  isArchived: boolean;
  gradeLevel: {
    id: string;
    gradeNumber: number;
    name: string;
    boardId: string;
  };
  catalog: {
    id: string;
    code: string;
    name: string;
    isActive: boolean;
    isShared: boolean;
  } | null;
  schoolConfig: {
    isActive: boolean;
    assignedAt: string;
  } | null;
  effectiveIsActive: boolean;
  _count?: {
    chapters: number;
  };
}

export interface SchoolOption {
  id: string;
  name: string;
  code: string;
  boardId: string;
  isActive: boolean;
  board?: {
    id: string;
    name: string;
    code: string;
  };
}

export interface CreateCatalogPayload {
  code: string;
  name: string;
  description?: string | null;
  isActive?: boolean;
  isShared?: boolean;
}

export interface UpdateCatalogPayload {
  name?: string;
  description?: string | null;
  isActive?: boolean;
  isShared?: boolean;
}

export interface OfferingMappingInput {
  gradeLevelId?: string;
  boardCode?: string;
  gradeNumber?: number;
  schoolId?: string | null;
  codeOverride?: string;
  nameOverride?: string;
  curriculumVersion?: string;
  isActive?: boolean;
}

export interface MapOfferingsResult {
  catalogId: string;
  createdCount: number;
  skippedCount: number;
}

export interface BulkImportError {
  rowNumber: number;
  field: string;
  message: string;
}

export interface BulkImportResult {
  valid: boolean;
  previewOnly?: boolean;
  totalRows: number;
  validRows?: number;
  errorCount?: number;
  errors?: BulkImportError[];
  catalogCreated?: number;
  catalogSkipped?: number;
  offeringsCreated?: number;
  offeringsSkipped?: number;
}
