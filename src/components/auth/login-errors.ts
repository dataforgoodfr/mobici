import type { LoginErrorCode } from '@/lib/auth/oidcLogin'

export const LOGIN_ERROR_MESSAGES: Record<LoginErrorCode, string> = {
  provider: "La connexion n'a pas pu aboutir. Réessaie dans un instant.",
  state: 'La connexion a expiré ou a été interrompue. Réessaie.',
  'email-missing':
    "Ton compte ne fournit pas d'adresse e-mail. Contacte la personne qui t'a invité·e.",
  'email-unverified': "Ton adresse e-mail n'est pas encore vérifiée. Vérifie-la, puis réessaie.",
  'access-denied': "Ton compte n'a pas accès à mobici.",
  'email-conflict':
    "Cette adresse e-mail est déjà liée à une autre identité. Contacte l'équipe mobici.",
}

export const DEFAULT_LOGIN_ERROR = 'Une erreur est survenue pendant la connexion.'
