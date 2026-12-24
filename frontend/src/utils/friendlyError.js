// Human-friendly bilingual (Gujarati + English) error translator.
// Never exposes raw HTTP codes, stack traces, JSON payloads, or "Failed to fetch" to shopkeepers.

export function getActiveLang() {
  try {
    const v = localStorage.getItem('dukanos_lang_v1');
    return v === 'gu' || v === 'en' ? v : 'gu';
  } catch {
    return 'gu';
  }
}

export function translateErrorMessage(rawMessage, status = 0, langOverride = null) {
  const lang = langOverride === 'en' || langOverride === 'gu' ? langOverride : getActiveLang();
  const isGu = lang === 'gu';
  const msg = String(rawMessage || '').trim();
  const lower = msg.toLowerCase();

  // Offline / Network / CORS / DNS
  if (
    (typeof navigator !== 'undefined' && navigator.onLine === false) ||
    /failed to fetch|networkerror|network request failed|load failed|err_internet|err_name_not_resolved/.test(lower)
  ) {
    return isGu
      ? 'ઇન્ટરનેટ કનેક્શન નથી. કૃપા કરીને Wi-Fi અથવા મોબાઇલ ડેટા તપાસો અને ફરી પ્રયાસ કરો.'
      : 'No internet connection. Please check your Wi-Fi or mobile data and try again.';
  }

  // Timeout / Abort
  if (/abort|timeout|took too long|timed out/.test(lower)) {
    return isGu
      ? 'જવાબ મળવામાં વધારે સમય લાગ્યો. કૃપા કરીને થોડી વાર પછી ફરી પ્રયાસ કરો.'
      : 'Connection took too long. Please wait a moment and try again.';
  }

  // Rate limit (429)
  if (status === 429 || /too many (attempts|failed|write|requests)/.test(lower)) {
    return isGu
      ? 'ઘણા બધા પ્રયાસ થયા છે. કૃપા કરીને થોડી મિનિટ પછી ફરી પ્રયાસ કરો.'
      : 'Too many attempts. Please wait a few minutes and try again.';
  }

  // Auth / Login / Session
  if (/invalid username or password/.test(lower)) {
    return isGu
      ? 'યુઝરનેમ અથવા પાસવર્ડ / PIN ખોટો છે. ફરીથી તપાસો.'
      : 'Incorrect username or password/PIN. Please try again.';
  }
  if (/current password.*incorrect/.test(lower)) {
    return isGu
      ? 'હાલનો પાસવર્ડ / PIN ખોટો છે.'
      : 'Your current password/PIN is incorrect.';
  }
  if (/current owner password\/pin is required/.test(lower)) {
    return isGu
      ? 'રીસેટ કરવા માટે સાચો Owner Password / PIN દાખલ કરો.'
      : 'Please enter your valid Owner Password / PIN to reset data.';
  }
  if (/invalid setup token|setup_token/.test(lower)) {
    return isGu
      ? 'સેટઅપ ટોકન ખોટો છે અથવા સર્વર પર SETUP_TOKEN સેટ નથી.'
      : 'Invalid Setup Token or SETUP_TOKEN is not configured on the server.';
  }
  if (/session revoked/.test(lower)) {
    return isGu
      ? 'ઘણા બધા ખોટા PIN પ્રયાસોના કારણે સેશન બંધ કરાયું છે. ફરી લોગઇન કરો.'
      : 'Session revoked after repeated wrong PIN attempts. Please sign in again.';
  }
  if (/numeric pin must be|alphanumeric password must be|simple sequence|stronger pin/.test(lower)) {
    return isGu
      ? 'મજબૂત 6+ અંકનો PIN (123456 જેવો નહીં) અથવા 8+ અક્ષરનો પાસવર્ડ રાખો.'
      : 'Use a stronger 6+ digit PIN (avoid sequences like 123456) or 8+ character password.';
  }
  if (/too weak or common/.test(lower)) {
    return isGu
      ? 'આ PIN બહુ સહેલો છે (1234, 0000 વગેરે ટાળો). મજબૂત 6+ અક્ષરનો પાસવર્ડ રાખો.'
      : 'This password/PIN is too weak (avoid 1234, 0000, admin). Use 6+ strong characters.';
  }
  if (/already configured/.test(lower)) {
    return isGu
      ? 'લોગઇન પહેલેથી સેટ છે. કૃપા કરીને સાઇન ઇન કરો.'
      : 'Account is already set up. Please sign in instead.';
  }
  if (status === 401 || /authentication required|unauthorized|sign in/.test(lower)) {
    return isGu
      ? 'તમારું સેશન સમાપ્ત થયું છે. કૃપા કરીને ફરીથી લોગઇન કરો.'
      : 'Your session has expired. Please sign in again.';
  }

  // Insufficient stock (extract product name & qty if available)
  const stockMatch = msg.match(/insufficient stock(?: in batch ([^ ]+))? for (.+?)(?: while packing| \(([^)]+)\))?$/i);
  if (stockMatch) {
    const batchLbl = stockMatch[1] ? ` (${stockMatch[1]})` : '';
    const itemName = stockMatch[2].trim();
    const leftInfo = stockMatch[3] ? ` — ${stockMatch[3]}` : '';
    return isGu
      ? `${itemName}${batchLbl} નો પૂરતો સ્ટોક નથી${leftInfo}. પહેલા માલ ઉમેરો.`
      : `Not enough stock for ${itemName}${batchLbl}${leftInfo}. Please add stock first.`;
  }
  if (/not enough stock|out of stock|insufficient stock/.test(lower)) {
    return isGu
      ? 'આ વસ્તુનો પૂરતો સ્ટોક ઉપલબ્ધ નથી. કૃપા કરીને પહેલા સ્ટોક ઉમેરો.'
      : 'Not enough stock available for this item. Please add stock first.';
  }

  // Duplicate barcode (409)
  const dupMatch = msg.match(/barcode ['"]?([^'"]+)['"]? is already linked to (.+)/i);
  if (dupMatch) {
    return isGu
      ? `આ બારકોડ (${dupMatch[1]}) પહેલેથી "${dupMatch[2]}" સાથે જોડાયેલો છે.`
      : `Barcode ${dupMatch[1]} is already linked to ${dupMatch[2]}.`;
  }
  if (status === 409) {
    return isGu
      ? 'આ માહિતી પહેલેથી ઉમેરેલી છે. કૃપા કરીને બીજી વિગત વાપરો.'
      : 'This record already exists. Please use a different value.';
  }

  // Udhar / Customer validation
  if (/udhar payment requires/.test(lower)) {
    return isGu
      ? 'ઉધાર બિલ માટે ગ્રાહકનું નામ અને મોબાઇલ નંબર જરૂરી છે.'
      : 'Customer name and mobile number are required for Udhar bills.';
  }
  if (/invalid (mobile|phone|customer phone)/.test(lower)) {
    return isGu
      ? 'કૃપા કરીને સાચો મોબાઇલ નંબર (ઓછામાં ઓછા 10 અંક) લખો.'
      : 'Please enter a valid mobile number (at least 10 digits).';
  }
  if (/invalid upi/.test(lower)) {
    return isGu
      ? 'કૃપા કરીને સાચો UPI ID લખો (દા.ત. name@okaxis).'
      : 'Please enter a valid UPI ID (for example: name@okaxis).';
  }
  if (/invalid barcode|barcode can only/.test(lower)) {
    return isGu
      ? 'બારકોડમાં ફક્ત અક્ષરો, નંબર અને - _ . / વાપરી શકાય.'
      : 'Barcode can only contain letters, numbers, and - _ . /';
  }
  if (
    /image payload too large|invalid avatar|unsafe script|payload too large|logo is still too large|invalid image file|could not read logo/.test(
      lower
    ) ||
    status === 413
  ) {
    return isGu
      ? 'ફોટો અથવા માહિતી બહુ મોટી/અમાન્ય છે. નાનો PNG/JPG ફોટો પસંદ કરો.'
      : 'The image or data is too large or invalid. Please choose a smaller PNG/JPG image.';
  }
  if (/completed order cannot|already completed|cancelled order/.test(lower)) {
    return isGu
      ? 'આ ઓર્ડર પહેલેથી પૂર્ણ અથવા રદ થઈ ગયો છે.'
      : 'This order is already completed or cancelled.';
  }
  if (/not found/.test(lower) || status === 404) {
    if (/barcode/.test(lower)) {
      return isGu
        ? 'આ બારકોડ સાથે કોઈ વસ્તુ જોડાયેલી નથી.'
        : 'No product is linked to this barcode yet.';
    }
    if (/order/.test(lower)) {
      return isGu
        ? 'આ ઓર્ડર મળ્યો નથી. કૃપા કરીને નંબર અથવા QR તપાસો.'
        : 'Order not found. Please check the order number or QR code.';
    }
    return isGu
      ? 'માંગેલી માહિતી મળી નથી.'
      : 'The requested item was not found.';
  }

  // Validation / Bad Request (400, 422)
  if (status === 422 || /value error|field required|string should have|input should be|greater than/.test(lower)) {
    return isGu
      ? 'કૃપા કરીને બધી જરૂરી વિગતો સાચી રીતે ભરો (નામ, ભાવ અને જથ્થો તપાસો).'
      : 'Please fill all required details accurately (check name, price, and quantity).';
  }
  if (status === 403) {
    return isGu
      ? 'આ કામ કરવા માટે પરવાનગી નથી.'
      : 'You do not have permission to perform this action.';
  }

  // Server / Database / Unknown 5xx errors — NEVER show raw technical detail
  if (
    status >= 500 ||
    /internal server error|sqlalchemy|mysql|sqlite|tidb|traceback|exception|syntax|undefined|cannot read|typeerror|json|http/i.test(
      lower
    )
  ) {
    return isGu
      ? 'હાલમાં થોડી ટેકનિકલ મુશ્કેલી આવી છે. કૃપા કરીને થોડી વાર પછી ફરી પ્રયાસ કરો.'
      : 'We ran into a temporary problem. Please try again in a moment.';
  }

  // Generic clean fallback for anything else unrecognized/non-user-friendly
  if (!msg || msg.length > 140 || /[{}\[\]]/.test(msg)) {
    return isGu
      ? 'કામ પૂર્ણ થઈ શક્યું નથી. કૃપા કરીને ફરી પ્રયાસ કરો.'
      : 'Could not complete this action. Please try again.';
  }

  return msg;
}
