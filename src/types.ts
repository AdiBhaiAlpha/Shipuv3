export interface Message {
  id: string;
  sender: 'user' | 'bot';
  text: string;
  createdAt: number;
}

export interface ChatSession {
  chatId: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  model?: string;
  pinned?: boolean;
  archived?: boolean;
}

export interface CreatorInfo {
  name: string;
  name_bn: string;
  designation: string;
  designation_bn: string;
  company: string;
  company_bn: string;
  bio: string;
  bio_bn: string;
  pictureUrl?: string;
  extraDetails?: string;
  extraDetails_bn?: string;
}

export type SupportedLanguage = 'en' | 'bn';
