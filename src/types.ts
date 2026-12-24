import React from 'react';

export interface CustomLink {
  id: string;
  headline: string;
  url: string;
}

export interface PublicationDetails {
  manuscriptTitle?: string;
  journal?: string;
  volume?: string;
  issue?: string;
  year?: string;
  publicationDate?: string;
  publisher?: string;
  eIssn?: string;
  doi?: string;
  signedBy?: string;
}

export interface Achievement {
  experience?: string;
  eventPhotos?: string[];
  github?: string;
  presentation?: string;
  offerLetter?: string;
  demoVideo?: string;
}

export interface Certificate {
  title: string;
  issuer: string;
  year: string;
  category: string;
  featured?: boolean;
  viewAchievement?: boolean;
  driveLink: string;
  thumbnailUrl?: string;
  achievement?: Achievement;
  publication?: PublicationDetails;
  links?: CustomLink[];
  github?: string;
  presentation?: string;
  offerLetter?: string;
  demoVideo?: string;
}

export interface Project {
  title: string;
  description: string;
  cardDescription?: string;
  image: string;
  category: string;
  tech: string[];
  cardTech?: string[];
  features?: string[];
  links?: CustomLink[];
  github?: string;
  demo?: string;
  videoDemo?: string;
  featured?: boolean;
}

declare global {
  namespace JSX {
    interface IntrinsicElements {
      'ion-icon': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & {
        name?: string;
      };
    }
  }
}
