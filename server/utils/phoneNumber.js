export default function parsePhoneNumber(value) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") return null;

  const phone = value.trim();
  if (!phone) return "";
  if (phone.length > 30 || !/^\+?[\d\s().-]+$/.test(phone)) return null;

  const digits = phone.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return null;

  return `${phone.startsWith("+") ? "+" : ""}${digits}`;
}
