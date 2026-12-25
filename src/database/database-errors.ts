import { QueryFailedError } from 'typeorm';

export class DatabaseErrors {
  static isUniqueViolation(error: unknown): boolean {
    return (
      error instanceof QueryFailedError &&
      String((error.driverError as { code?: string }).code).startsWith(
        'SQLITE_CONSTRAINT_UNIQUE',
      )
    );
  }
}
