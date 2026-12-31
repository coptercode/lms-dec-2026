import { BoardId, BoardInfo } from '../types/lms';

export const BOARDS: Record<BoardId, BoardInfo> = {
  TN_STATE: {
    id: 'TN_STATE',
    name: 'Tamil Nadu State Board (Samacheer Kalvi)',
    shortName: 'TN State Board',
    nameTa: 'தமிழ்நாடு மாநிலப் பாடத்திட்டம் (சமச்சீர் கல்வி)',
    classes: [9, 10, 11, 12],
    assessmentStructure: '100-Mark Pattern (Part I: 1-Mark, Part II: 2-Mark, Part III: 3-Mark, Part IV: 5-Mark + Practical)',
    gradingScale: 'Percentage & Distinction (Pass: 35%, Chapter Gate: >70%)',
    subjectsByClass: {
      9: ['Tamil', 'English', 'Mathematics', 'Science', 'Social Science'],
      10: ['Tamil', 'English', 'Mathematics', 'Science', 'Social Science'],
      11: ['Tamil', 'English', 'Physics', 'Chemistry', 'Mathematics', 'Computer Science', 'Biology'],
      12: ['Tamil', 'English', 'Physics', 'Chemistry', 'Mathematics', 'Computer Science', 'Biology'],
    },
  },
  CBSE: {
    id: 'CBSE',
    name: 'Central Board of Secondary Education (NCERT)',
    shortName: 'CBSE',
    nameTa: 'மத்திய இடைநிலைக் கல்வி வாரியம் (CBSE)',
    classes: [9, 10, 11, 12],
    assessmentStructure: '80-Mark Theory + 20-Mark Internal Assessment (Competency-Based + Case Study)',
    gradingScale: 'A1–E Relative 9-Point Grade Scale (Chapter Gate: >70%)',
    subjectsByClass: {
      9: ['English', 'Tamil / Hindi', 'Mathematics', 'Science', 'Social Science'],
      10: ['English', 'Tamil / Hindi', 'Mathematics Standard', 'Science', 'Social Science'],
      11: ['English Core', 'Physics', 'Chemistry', 'Mathematics', 'Computer Science', 'Biology'],
      12: ['English Core', 'Physics', 'Chemistry', 'Mathematics', 'Computer Science', 'Economics'],
    },
  },
  ICSE: {
    id: 'ICSE',
    name: 'Indian Certificate of Secondary Education (CISCE)',
    shortName: 'ICSE',
    nameTa: 'இந்திய இடைநிலைக் கல்விச் சான்றிதழ் (ICSE)',
    classes: [9, 10],
    assessmentStructure: '80-Mark External Written Exam + 20-Mark Internal Assessment (Separate Sciences)',
    gradingScale: '1–9 CISCE Grade Scale (1 Highest; Chapter Gate: >70%)',
    subjectsByClass: {
      9: ['English Literature', 'Mathematics', 'Physics', 'Chemistry', 'Biology', 'History & Civics', 'Geography', 'Computer Applications'],
      10: ['English Literature', 'Mathematics', 'Physics', 'Chemistry', 'Biology', 'History & Civics', 'Geography', 'Computer Applications'],
      11: ['English Literature', 'Mathematics', 'Physics', 'Chemistry', 'Biology'],
      12: ['English Literature', 'Mathematics', 'Physics', 'Chemistry', 'Biology'],
    },
  },
  ISC: {
    id: 'ISC',
    name: 'Indian School Certificate (CISCE Senior Secondary)',
    shortName: 'ISC',
    nameTa: 'இந்தியப் பள்ளிக் கல்விச் சான்றிதழ் (ISC)',
    classes: [11, 12],
    assessmentStructure: '70-Mark Theory + 30-Mark Practical/Project Work (Structured Analytical Questions)',
    gradingScale: '1–9 CISCE Senior Grade Scale (Chapter Gate: >70%)',
    subjectsByClass: {
      9: ['English', 'Mathematics', 'Physics', 'Chemistry'],
      10: ['English', 'Mathematics', 'Physics', 'Chemistry'],
      11: ['English', 'Physics', 'Chemistry', 'Mathematics', 'Computer Science', 'Biology', 'Commerce'],
      12: ['English', 'Physics', 'Chemistry', 'Mathematics', 'Computer Science', 'Biology', 'Accountancy'],
    },
  },
};

export const ACADEMIC_YEARS = ['2026–2027', '2025–2026', '2027–2028'];

export const SCHOOLS = [
  { id: 'sch-1', name: 'Chennai Vidya Mandir Higher Secondary School', city: 'Chennai', boards: ['TN_STATE', 'CBSE'] as BoardId[] },
  { id: 'sch-2', name: 'Madurai Bharathi Academy', city: 'Madurai', boards: ['TN_STATE'] as BoardId[] },
  { id: 'sch-3', name: 'Coimbatore St. Thomas International', city: 'Coimbatore', boards: ['ICSE', 'ISC', 'CBSE'] as BoardId[] },
  { id: 'sch-4', name: 'Trichy Cauvery Senior Secondary School', city: 'Tiruchirappalli', boards: ['CBSE', 'TN_STATE'] as BoardId[] },
];
