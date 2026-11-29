import "server-only";

export { db, getDataDirectory, getGeneratedDirectory, safeMediaPath } from "./database-connection";
export {
  claimQueuedJob,
  createJob,
  getJob,
  getJobHeartbeat,
  getJobProgressSnapshot,
  getOrCreateActiveJob,
  listProjectJobs,
  listQueuedJobs,
  mapJob,
  recoverInterruptedJobs,
  reconcileStaleCreativeJob,
  setJobProgress,
  touchJobLease,
} from "./database-jobs";
export {
  appendCreationSessionMessage,
  appendProjectChatMessage,
  attachCreationSessionToProject,
  createCreationSession,
  deleteCreativeSession,
  getCreationSession,
  listCreativeSessions,
  listProjectChatMessages,
  replaceProjectChatMessages,
  saveCreationSession,
} from "./database-sessions";
export {
  createProject,
  createProjectFromCreationSession,
  createProjectWithCreativeJob,
  deleteProjectPermanently,
  getProject,
  listProjects,
  moveProjectToTrash,
  purgeExpiredTrash,
  restoreProjectFromTrash,
  updateProject,
} from "./database-projects";
export {
  listAssetRevisions,
  recordAssetRevision,
  replaceCharacters,
  replaceEpisodes,
  replaceShots,
  restoreAssetRevision,
  saveEpisodeOutline,
  saveStoryboardBatch,
  updateCharacter,
  updateCharacterImage,
  updateEpisode,
  updateEpisodeScript,
  updateEpisodeVideo,
  updateShot,
  updateShotMedia,
} from "./database-assets";
