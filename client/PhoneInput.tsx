export const brazilianAreaCodes = [
  "11",
  "12",
  "13",
  "14",
  "15",
  "16",
  "17",
  "18",
  "19",
  "21",
  "22",
  "24",
  "27",
  "28",
  "31",
  "32",
  "33",
  "34",
  "35",
  "37",
  "38",
  "41",
  "42",
  "43",
  "44",
  "45",
  "46",
  "47",
  "48",
  "49",
  "51",
  "53",
  "54",
  "55",
  "61",
  "62",
  "63",
  "64",
  "65",
  "66",
  "67",
  "68",
  "69",
  "71",
  "73",
  "74",
  "75",
  "77",
  "79",
  "81",
  "82",
  "83",
  "84",
  "85",
  "86",
  "87",
  "88",
  "89",
  "91",
  "92",
  "93",
  "94",
  "95",
  "96",
  "97",
  "98",
  "99",
];

export function PhoneInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const raw = value.replace(/\D/g, "");
  const national = raw.length > 11 && raw.startsWith("55") ? raw.slice(2) : raw;
  const code = brazilianAreaCodes.includes(national.slice(0, 2))
    ? national.slice(0, 2)
    : "";
  return (
    <div className="phone-with-ddd">
      <select
        aria-label="DDD"
        value={code}
        onChange={(e) =>
          onChange(e.target.value + (code ? national.slice(2) : national))
        }
      >
        <option value="" disabled>
          DDD
        </option>
        {brazilianAreaCodes.map((ddd) => (
          <option key={ddd} value={ddd}>
            {ddd}
          </option>
        ))}
      </select>
      <div className="phone-input">
        <span>+55</span>
        <input
          aria-label="WhatsApp com DDD"
          placeholder="(DDD) 99999-9999"
          type="tel"
          autoComplete="tel-national"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required
        />
      </div>
    </div>
  );
}
