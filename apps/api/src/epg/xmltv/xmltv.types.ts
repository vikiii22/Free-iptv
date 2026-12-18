export interface XmltvChannel {
  id: string;
  displayName: string | null;
  icon: string | null;
}

export interface XmltvProgramme {
  channelId: string;
  title: string;
  description: string | null;
  category: string | null;
  icon: string | null;
  rating: string | null;
  startAt: Date;
  endAt: Date;
}

export interface ParsedXmltv {
  channels: XmltvChannel[];
  programmes: XmltvProgramme[];
  errors: string[];
}
