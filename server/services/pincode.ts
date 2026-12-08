export interface PincodeLookupResult {
  valid: boolean;
  serviceable: boolean;
  pincode: string;
  city: string;
  state: string;
  codAvailable: boolean;
  estimatedDays: string;
}

interface PrefixMapping {
  prefixes: string[];
  city: string;
  state: string;
  days: string;
}

const MAJOR_CITY_PREFIXES: PrefixMapping[] = [
  { prefixes: ['110'], city: 'New Delhi', state: 'Delhi', days: '2–3 business days' },
  { prefixes: ['122'], city: 'Gurugram', state: 'Haryana', days: '2–3 business days' },
  { prefixes: ['201'], city: 'Noida', state: 'Uttar Pradesh', days: '2–3 business days' },
  { prefixes: ['121'], city: 'Faridabad', state: 'Haryana', days: '2–3 business days' },
  { prefixes: ['160'], city: 'Chandigarh', state: 'Chandigarh', days: '3–4 business days' },
  { prefixes: ['141'], city: 'Ludhiana', state: 'Punjab', days: '3–5 business days' },
  { prefixes: ['143'], city: 'Amritsar', state: 'Punjab', days: '4–5 business days' },
  { prefixes: ['226'], city: 'Lucknow', state: 'Uttar Pradesh', days: '3–4 business days' },
  { prefixes: ['208'], city: 'Kanpur', state: 'Uttar Pradesh', days: '3–5 business days' },
  { prefixes: ['302'], city: 'Jaipur', state: 'Rajasthan', days: '3–4 business days' },
  { prefixes: ['380'], city: 'Ahmedabad', state: 'Gujarat', days: '3–4 business days' },
  { prefixes: ['395'], city: 'Surat', state: 'Gujarat', days: '3–4 business days' },
  { prefixes: ['390'], city: 'Vadodara', state: 'Gujarat', days: '3–4 business days' },
  { prefixes: ['400'], city: 'Mumbai', state: 'Maharashtra', days: '2–3 business days' },
  { prefixes: ['401'], city: 'Thane', state: 'Maharashtra', days: '2–4 business days' },
  { prefixes: ['411'], city: 'Pune', state: 'Maharashtra', days: '2–3 business days' },
  { prefixes: ['440'], city: 'Nagpur', state: 'Maharashtra', days: '3–4 business days' },
  { prefixes: ['452'], city: 'Indore', state: 'Madhya Pradesh', days: '3–4 business days' },
  { prefixes: ['462'], city: 'Bhopal', state: 'Madhya Pradesh', days: '3–5 business days' },
  { prefixes: ['500'], city: 'Hyderabad', state: 'Telangana', days: '2–3 business days' },
  { prefixes: ['530'], city: 'Visakhapatnam', state: 'Andhra Pradesh', days: '3–5 business days' },
  { prefixes: ['560'], city: 'Bengaluru', state: 'Karnataka', days: '1–2 business days' },
  { prefixes: ['570'], city: 'Mysuru', state: 'Karnataka', days: '2–3 business days' },
  { prefixes: ['600'], city: 'Chennai', state: 'Tamil Nadu', days: '2–3 business days' },
  { prefixes: ['641'], city: 'Coimbatore', state: 'Tamil Nadu', days: '3–4 business days' },
  { prefixes: ['682'], city: 'Kochi', state: 'Kerala', days: '3–4 business days' },
  { prefixes: ['695'], city: 'Thiruvananthapuram', state: 'Kerala', days: '3–5 business days' },
  { prefixes: ['700'], city: 'Kolkata', state: 'West Bengal', days: '2–4 business days' },
  { prefixes: ['751'], city: 'Bhubaneswar', state: 'Odisha', days: '3–5 business days' },
  { prefixes: ['781'], city: 'Guwahati', state: 'Assam', days: '4–6 business days' },
  { prefixes: ['800'], city: 'Patna', state: 'Bihar', days: '4–5 business days' },
  { prefixes: ['834'], city: 'Ranchi', state: 'Jharkhand', days: '4–5 business days' },
];

function getStateByTwoDigitPrefix(two: number): { city: string; state: string; days: string } {
  if (two === 11) return { city: 'Delhi NCR', state: 'Delhi', days: '2–4 business days' };
  if (two >= 12 && two <= 13) return { city: 'Haryana Region', state: 'Haryana', days: '3–5 business days' };
  if (two >= 14 && two <= 16) return { city: 'Punjab Region', state: 'Punjab', days: '3–5 business days' };
  if (two === 17) return { city: 'Shimla / HP Region', state: 'Himachal Pradesh', days: '4–6 business days' };
  if (two >= 18 && two <= 19) return { city: 'Jammu & Kashmir Region', state: 'Jammu & Kashmir', days: '5–7 business days' };
  if (two >= 20 && two <= 28) return { city: 'Uttar Pradesh Region', state: 'Uttar Pradesh', days: '3–5 business days' };
  if (two >= 30 && two <= 34) return { city: 'Rajasthan Region', state: 'Rajasthan', days: '3–5 business days' };
  if (two >= 36 && two <= 39) return { city: 'Gujarat Region', state: 'Gujarat', days: '3–5 business days' };
  if (two >= 40 && two <= 44) return { city: 'Maharashtra Region', state: 'Maharashtra', days: '3–4 business days' };
  if (two >= 45 && two <= 48) return { city: 'Madhya Pradesh Region', state: 'Madhya Pradesh', days: '3–5 business days' };
  if (two === 49) return { city: 'Raipur / CG Region', state: 'Chhattisgarh', days: '4–5 business days' };
  if (two >= 50 && two <= 50) return { city: 'Telangana Region', state: 'Telangana', days: '3–4 business days' };
  if (two >= 51 && two <= 53) return { city: 'Andhra Pradesh Region', state: 'Andhra Pradesh', days: '3–5 business days' };
  if (two >= 56 && two <= 59) return { city: 'Karnataka Region', state: 'Karnataka', days: '2–4 business days' };
  if (two >= 60 && two <= 64) return { city: 'Tamil Nadu Region', state: 'Tamil Nadu', days: '3–4 business days' };
  if (two >= 67 && two <= 69) return { city: 'Kerala Region', state: 'Kerala', days: '3–5 business days' };
  if (two >= 70 && two <= 74) return { city: 'West Bengal Region', state: 'West Bengal', days: '3–5 business days' };
  if (two >= 75 && two <= 77) return { city: 'Odisha Region', state: 'Odisha', days: '4–5 business days' };
  if (two === 78) return { city: 'Assam Region', state: 'Assam', days: '4–6 business days' };
  if (two === 79) return { city: 'North East Region', state: 'North East India', days: '5–7 business days' };
  if (two >= 80 && two <= 85) return { city: 'Bihar & Jharkhand Region', state: 'Bihar', days: '4–6 business days' };
  return { city: 'India Serviceable Area', state: 'India', days: '4–6 business days' };
}

export function lookupIndianPincode(pincode: string): PincodeLookupResult {
  const clean = pincode.trim();
  if (!/^[1-9]\d{5}$/.test(clean)) {
    return {
      valid: false,
      serviceable: false,
      pincode: clean,
      city: '',
      state: '',
      codAvailable: false,
      estimatedDays: '',
    };
  }

  // Army Postal Service (90xxxx–99xxxx) is excluded from standard COD courier
  const firstTwo = Number(clean.slice(0, 2));
  if (firstTwo >= 90) {
    return {
      valid: true,
      serviceable: false,
      pincode: clean,
      city: 'Army Postal Service',
      state: 'APO / FPO',
      codAvailable: false,
      estimatedDays: 'Not serviceable via courier',
    };
  }

  const three = clean.slice(0, 3);
  const exact = MAJOR_CITY_PREFIXES.find((entry) => entry.prefixes.includes(three));
  if (exact) {
    return {
      valid: true,
      serviceable: true,
      pincode: clean,
      city: exact.city,
      state: exact.state,
      codAvailable: true,
      estimatedDays: exact.days,
    };
  }

  const fallback = getStateByTwoDigitPrefix(firstTwo);
  return {
    valid: true,
    serviceable: true,
    pincode: clean,
    city: fallback.city,
    state: fallback.state,
    codAvailable: true,
    estimatedDays: fallback.days,
  };
}
