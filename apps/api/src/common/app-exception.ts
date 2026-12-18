import { HttpException } from '@nestjs/common';

export class AppException extends HttpException {
  readonly code: string;
  readonly details?: unknown;

  constructor(code: string, status: number, message: string, details?: unknown) {
    super({ code, message, details }, status);
    this.code = code;
    this.details = details;
  }
}

export function errorBody(
  statusCode: number,
  code: string,
  message: string,
  details?: unknown,
): { statusCode: number; code: string; message: string; details?: unknown } {
  return details === undefined
    ? { statusCode, code, message }
    : { statusCode, code, message, details };
}
