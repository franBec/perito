type LogLevel = "info" | "warn" | "error";

type LogFields = Record<string, unknown>;

function serializeCause(value: unknown): unknown {
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      stack: value.stack,
    };
  }

  return value;
}

function write(level: LogLevel, message: string, fields: LogFields = {}) {
  const entry: LogFields = {
    level,
    message,
    time: new Date().toISOString(),
    ...fields,
  };

  if (entry.cause !== undefined) {
    entry.cause = serializeCause(entry.cause);
  }

  const line = JSON.stringify(entry);

  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  info: (message: string, fields?: LogFields) => write("info", message, fields),
  warn: (message: string, fields?: LogFields) => write("warn", message, fields),
  error: (message: string, fields?: LogFields) =>
    write("error", message, fields),
};
