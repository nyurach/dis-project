/**
 * Public API of the data-access layer. The backend should import from here only.
 *
 *   import { login, submitHomework, ... } from '../tigress-db/src/index.js';
 *
 * Every service function that acts for a logged-in user takes that user
 * (`actor`, from getUserBySessionToken) as its first argument and checks the role.
 */

// Accounts (registration, login, sessions)
export {
  registerUser, login, getUserBySessionToken, logout, cleanupStaleReservations, findUserByEmailInternal,
} from './services/authService.js';

// Pages
export { getStudentPage, getStudentSchedule } from './services/studentService.js';
export { getTeacherPage } from './services/teacherService.js';

// Homework: students submit, teachers check
export {
  getHomework, submitHomework, getMySubmission,
  listSubmissionsForReview, getSubmissionForReview, gradeSubmission,
} from './services/homeworkService.js';

// Catalogue: change course content, copy it to the other regions
export { listCourseLessons, renameLesson } from './services/catalogueService.js';
export {
  replicateCatalogue, startReplicator, getCatalogueChecksums, type ReplicationReport,
} from './services/replicationService.js';

// Infrastructure
export { regionForCountry } from './db/regionRouter.js';
export { regionPool, directoryPool, withTransaction, closeAllPools } from './db/pools.js';
export { REGIONS, DEFAULT_REGION, type RegionCode } from './config.js';
export { AppError, AuthError, HTTP_STATUS, type AppErrorCode, type AuthErrorCode } from './errors.js';
export type * from './types.js';
