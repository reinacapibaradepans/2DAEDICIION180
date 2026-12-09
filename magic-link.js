export const RESEND_DELAY_MS = 60_000;

export function awardLinkRedirect(origin) {
  return new URL('/?award_auth=1', origin).href;
}

// The Supabase client consumes the credentials in the URL during initialization.
export function readAwardCallback(href) {
  const url = new URL(href);
  const fragment = new URLSearchParams(url.hash.slice(1));
  const type = fragment.get('type');
  const explicit = url.searchParams.get('award_auth') === '1';
  const accessToken = fragment.get('access_token');
  if (type === 'recovery' || (!explicit && !(accessToken && ['signup', 'magiclink'].includes(type)))) {
    return null;
  }
  return {
    accessToken: fragment.get('refresh_token') ? accessToken : null,
    failed: ['error', 'error_code', 'error_description'].some(key =>
      fragment.has(key) || url.searchParams.has(key)
    )
  };
}

export function sessionFromAwardLink(callback, session) {
  return Boolean(callback && !callback.failed && callback.accessToken && session?.access_token === callback.accessToken);
}

export function magicLinkProblem(error, hasNames) {
  const message = String(error?.message ?? '');
  if (error?.status === 429 || error?.code === 'over_email_send_rate_limit' || error?.code === 'over_request_rate_limit') {
    return { message: 'Espera antes de pedir otro enlace. Supabase limita los reenvíos.', cooldown: true };
  }
  if (!hasNames && ((error?.status === 400 && /completa el registro institucional/i.test(message)) ||
    ((error?.status === 400 || error?.status === 422) && /(?:nombre|apellido).*(?:obligatori|requerid)/i.test(message)))) {
    return { message: 'Indica tu nombre completo una sola vez para crear tu perfil.', needsNames: true };
  }
  if (error?.status === 403 || /padrón|no autorizad|allowlist/i.test(message)) {
    return { message: 'Este correo o área no está autorizado. Revisa los datos del padrón de 180DC.' };
  }
  return { message: 'No pudimos enviar el enlace. Revisa los datos e inténtalo de nuevo en unos minutos.' };
}
