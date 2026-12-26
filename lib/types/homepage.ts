export interface InstituteInformation {
  name: string;
  subtitle: string;
  theme: string;
}

export interface ClassSession {
  status: "live" | "scheduled" | "paused" | "ended" | "inactive";
  lecturerName: string;
  topicTitle: string;
  topics: string[];
  classDate: string | null;
  startsAt: string | null;
  endsAt: string | null;
  timeZone: string;
  attendeeCount?: number;
  announcement?: string | null;
}

export interface HomepageContent {
  institute: InstituteInformation;
  classSession: ClassSession | null;
  announcement: string | null;
}
