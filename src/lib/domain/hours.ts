export type HoursValidationError = {
  field: "open" | "close" | "range";
  message: string;
};

const HH_MM = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function minutes(value: string): number {
  const [hour, minute] = value.split(":");
  return Number(hour) * 60 + Number(minute);
}

/** Validates the local profile hours without touching persisted state. */
export function validateHours(
  open: string,
  close: string,
  flexible = false
): HoursValidationError | null {
  if (!HH_MM.test(open)) {
    return {
      field: "open",
      message: "Enter an opening time in HH:mm format.",
    };
  }

  if (flexible) return null;

  if (!HH_MM.test(close)) {
    return {
      field: "close",
      message: "Enter a closing time in HH:mm format.",
    };
  }

  if (minutes(open) >= minutes(close)) {
    return {
      field: "range",
      message: "Opening time must be earlier than closing time.",
    };
  }

  return null;
}
