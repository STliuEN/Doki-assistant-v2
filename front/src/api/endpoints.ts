export const endpoints = {
  // Auth
  login: '/api/user/login',
  refreshToken: '/api/user/refresh-token',
  logout: '/api/user/logout',
  register: '/api/user/register',
  profile: '/api/user/detail',
  userUpdate: '/api/user/update',
  changePassword: '/api/user/reset-password',

  // File upload
  uploadFile: '/file/upload/',

  workbench: '/api/workbench',
  music: '/api/music',

  // AI Chat
  agentQueryStream: '/api/chat/agent/query/stream',
  chatPromptModes: '/api/chat/prompt-modes',
  chatSkills: '/api/chat/skills',
  ragQuery: '/api/chat/rag/query',
  dialogueTranslateStream: '/api/translate/dialogue/stream',

  // Skills
  skillCatalog: '/api/skills/catalog',
  skillDetail: (id: string) => `/api/skills/${id}`,
  skillDraftCreate: '/api/skills/drafts',
  skillDraftUpdate: (id: string) => `/api/skills/${id}/draft`,
  skillPublish: (id: string) => `/api/skills/${id}/publish`,
  skillDelete: (id: string) => `/api/skills/${id}`,
  skillImports: '/api/skills/imports',
  skillImportDetail: (id: string) => `/api/skills/imports/${id}`,
  skillImportApprove: (id: string) => `/api/skills/imports/${id}/approve`,
  skillSettings: (id: string) => `/api/skills/${id}/settings`,
  skillVersions: (id: string) => `/api/skills/${id}/versions`,
  skillVersionActivate: (id: string, version: string) => `/api/skills/${id}/versions/${version}/activate`,
  skillRollback: (id: string) => `/api/skills/${id}/rollback`,
  skillVersionExport: (id: string, version: string) => `/api/skills/${id}/versions/${version}/export`,

  toolCatalog: '/api/tools/catalog',
  toolCreate: '/api/tools',
  toolUpdate: (id: string) => `/api/tools/${id}`,
  toolDelete: (id: string) => `/api/tools/${id}`,

  mcpServers: '/api/mcp/servers',
  mcpPermissions: '/api/mcp/permissions',
  mcpRefreshAll: '/api/mcp/servers/refresh',
  mcpServerUpdate: (id: string) => `/api/mcp/servers/${id}`,
  mcpServerDelete: (id: string) => `/api/mcp/servers/${id}`,
  mcpTools: '/api/mcp/tools',
  mcpToolUpdate: (id: string) => `/api/mcp/tools/${id}`,
  mcpToolDelete: (id: string) => `/api/mcp/tools/${id}`,

  // Model Config
  modelConfigList: '/api/model-config/list',
  modelConfigSystemDefault: '/api/model-config/system-default',
  modelConfigCreate: '/api/model-config/create',
  modelConfigUpdate: (id: string) => `/api/model-config/${id}`,
  modelConfigDelete: (id: string) => `/api/model-config/${id}`,
  modelConfigSetDefault: (id: string) => `/api/model-config/${id}/set-default`,
  modelConfigTest: '/api/model-config/test',
  modelConfigTestSystemDefault: '/api/model-config/system-default/test',
  modelConfigTestSaved: (id: string) => `/api/model-config/${id}/test`,
  modelConfigOllamaModels: '/api/model-config/ollama/models',

  // Sessions
  getSession: (id: string) => `/api/chat/session/${id}`,
  getSessionMessages: (id: string) => `/api/chat/session/${id}/messages`,
  deleteSessionMessage: (sessionId: string, messageId: number, mode = 'single') => (
    `/api/chat/session/${sessionId}/messages/${messageId}?mode=${encodeURIComponent(mode)}`
  ),
  regenerateSessionMessage: (sessionId: string, messageId: number) => (
    `/api/chat/session/${sessionId}/messages/${messageId}/regenerate/stream`
  ),
  deleteSession: (id: string) => `/api/chat/session/${id}`,
  getAllSessions: '/api/chat/sessions',
  getUserSessions: (userId: string) => `/api/chat/sessions/${userId}`,

  // Knowledge Base
  uploadSingleFile: '/api/knowledge/add/single',
  uploadMultipleFiles: '/api/knowledge/add/multiple',
  uploadMultipleStream: '/api/knowledge/add/multiple/stream',
  cleanVectors: '/api/knowledge/clean',
  knowledgeList: '/api/knowledge/list',
  knowledgeDetail: '/api/knowledge/detail',
  knowledgeChunks: '/api/knowledge/chunks',
  knowledgeSource: '/api/knowledge/source',
  knowledgeImage: (md5: string, filename: string) => `/api/knowledge/image/${md5}/${filename}`,
  knowledgeMd5List: '/api/knowledge/md5/list',
  knowledgeMd5Delete: (md5: string) => `/api/knowledge/md5/delete/${md5}`,
  knowledgeDeleteFilename: '/api/knowledge/delete/filename',
  knowledgeEmbeddingCurrent: '/api/knowledge/embedding/current',
  knowledgeEmbeddingOllamaModels: '/api/knowledge/embedding/ollama/models',
  knowledgeEmbeddingSwitch: '/api/knowledge/embedding/switch',
  knowledgeRerankerCurrent: '/api/knowledge/reranker/current',
  knowledgeRerankerLocalModels: '/api/knowledge/reranker/local-models',
  knowledgeRerankerSwitch: '/api/knowledge/reranker/switch',

  // Documents reorder
  reorderDocuments: '/api/chat/reorder',

  // Notes
  noteCreate: '/api/note/create',
  noteUpdate: (id: string) => `/api/note/${id}`,
  noteDelete: (id: string) => `/api/note/${id}`,
  noteDetail: (id: string) => `/api/note/${id}`,
  noteList: '/api/note/list',
  noteSearch: '/api/note/search',
  noteAutoTag: (id: string) => `/api/note/${id}/auto-tag`,
  noteRelated: (id: string) => `/api/note/${id}/related`,
  noteDownload: (id: string) => `/api/note/${id}/download`,
  notePin: (id: string) => `/api/note/${id}/pin`,
  noteAutocomplete: '/api/note/autocomplete',
  noteStats: '/api/note/stats',
  noteAssistStream: '/api/note/assist/stream',

  // Batch operations
  noteBatchDelete: '/api/note/batch/delete',
  noteBatchDownload: '/api/note/batch/download',
  noteBatchCategory: '/api/note/batch/category',
  noteBatchPin: '/api/note/batch/pin',
  noteCategoryDelete: (category: string) => `/api/note/category/${encodeURIComponent(category)}`,

  // Memory
  memoryToday: '/api/memory/today',
  memoryList: '/api/memory/list',
  memoryDetail: (id: string) => `/api/memory/${id}`,
  memoryCreate: '/api/memory/create',
  memoryUpdate: (id: string) => `/api/memory/${id}`,
  memoryComplete: (id: string) => `/api/memory/${id}/complete`,
  memoryReviewed: (id: string) => `/api/memory/${id}/reviewed`,
  memoryPostpone: (id: string) => `/api/memory/${id}/postpone`,
  memoryArchive: (id: string) => `/api/memory/${id}/archive`,
  memoryDelete: (id: string) => `/api/memory/${id}`,
  memoryReviewQuestion: (id: string) => `/api/memory/${id}/review-question`,

  // Note Templates
  noteTemplateList: '/api/note-template/list',
  noteTemplateCreate: '/api/note-template/create',
  noteTemplateUpdate: (id: string) => `/api/note-template/${id}`,
  noteTemplateDelete: (id: string) => `/api/note-template/${id}`,
  noteTemplateReorder: '/api/note-template/reorder',
} as const
