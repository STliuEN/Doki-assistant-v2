/*
 * AUTO-GENERATED FILE — DO NOT EDIT MANUALLY.
 * Source: backend/openapi.json
 * Regenerate: npm --prefix front run generate:api-types
 */

export interface paths {
  "/": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_dict_str__str__"]
        }
      }
    }
  }
  "/api/chat/agent/confirm": {
    post: {
      requestBody: {
        "application/json": components['schemas']["ConfirmActionRequest"]
      }
      responses: {
        "200": {
          "text/event-stream": string
        }
        "410": unknown
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/chat/agent/query/stream": {
    post: {
      requestBody: {
        "application/json": components['schemas']["QueryRequest"]
      }
      responses: {
        "200": {
          "text/event-stream": string
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/chat/prompt-modes": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
      }
    }
  }
  "/api/chat/rag/query": {
    post: {
      requestBody: {
        "application/json": components['schemas']["RAGRequest"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_RAGResponse_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/chat/reorder": {
    post: {
      requestBody: {
        "application/json": components['schemas']["ReorderRequest"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_ReorderResponse_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/chat/session/{session_id}": {
    get: {
      parameters: {
        path: {
          session_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_SessionResponse_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
    delete: {
      parameters: {
        path: {
          session_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/chat/session/{session_id}/messages": {
    get: {
      parameters: {
        path: {
          session_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_SessionMessagesResponse_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/chat/session/{session_id}/messages/{message_id}": {
    delete: {
      parameters: {
        query: {
          mode?: string
        }
        path: {
          message_id: number
          session_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_DeleteMessageResponse_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/chat/session/{session_id}/messages/{message_id}/regenerate/stream": {
    post: {
      parameters: {
        path: {
          message_id: number
          session_id: string
        }
      }
      requestBody: {
        "application/json": components['schemas']["RegenerateRequest"]
      }
      responses: {
        "200": {
          "text/event-stream": string
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/chat/sessions": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
      }
    }
  }
  "/api/chat/sessions/{user_id}": {
    get: {
      parameters: {
        path: {
          user_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/chat/skills": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_SkillCatalogResponse_"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/jobs": {
    get: {
      parameters: {
        query: {
          correlation_id?: string | null
          limit?: number
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/jobs/{job_id}": {
    get: {
      parameters: {
        path: {
          job_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/knowledge/add/multiple": {
    post: {
      requestBody: {
        "multipart/form-data": components['schemas']["Body_add_vector_multiple_api_knowledge_add_multiple_post"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/knowledge/add/multiple/stream": {
    post: {
      requestBody: {
        "multipart/form-data": components['schemas']["Body_add_vector_multiple_stream_api_knowledge_add_multiple_stream_post"]
      }
      responses: {
        "200": {
          "text/event-stream": string
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/knowledge/add/single": {
    post: {
      requestBody: {
        "multipart/form-data": components['schemas']["Body_add_vector_single_api_knowledge_add_single_post"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/knowledge/chunks": {
    get: {
      parameters: {
        query: {
          filename: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_DocumentChunksResponse_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/knowledge/clean": {
    delete: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/knowledge/delete/filename": {
    delete: {
      parameters: {
        query: {
          delete_documents?: boolean
          filename: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/knowledge/detail": {
    get: {
      parameters: {
        query: {
          filename: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_KnowledgeDocumentDetail_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/knowledge/embedding/current": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
      }
    }
  }
  "/api/knowledge/embedding/ollama/models": {
    get: {
      parameters: {
        query: {
          base_url?: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/knowledge/embedding/switch": {
    post: {
      requestBody: {
        "application/json": components['schemas']["EmbeddingSwitchRequest"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/knowledge/image/{md5}/{filename}": {
    get: {
      parameters: {
        path: {
          filename: string
          md5: string
        }
      }
      responses: {
        "200": {
          "application/json": unknown
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/knowledge/images/all/{md5}": {
    get: {
      parameters: {
        path: {
          md5: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/knowledge/list": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_KnowledgeListResponse_"]
        }
      }
    }
  }
  "/api/knowledge/md5/clear": {
    delete: {
      parameters: {
        query: {
          delete_documents?: boolean
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/knowledge/md5/delete/{md5_value}": {
    delete: {
      parameters: {
        query: {
          delete_documents?: boolean
        }
        path: {
          md5_value: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/knowledge/md5/list": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_MD5ListResponse_"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/knowledge/md5/{md5_value}": {
    get: {
      parameters: {
        path: {
          md5_value: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_MD5Record_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/knowledge/rag/index-config": {
    put: {
      requestBody: {
        "application/json": components['schemas']["IndexUpdate"]
      }
      responses: {
        "202": {
          "application/json": components['schemas']["ApiResponse_RagStatus_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/knowledge/rag/query-config": {
    put: {
      requestBody: {
        "application/json": components['schemas']["QueryUpdate"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_RagStatus_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/knowledge/rag/rebuild": {
    post: {
      responses: {
        "202": {
          "application/json": components['schemas']["ApiResponse_RagStatus_"]
        }
      }
    }
  }
  "/api/knowledge/rag/status": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_RagStatus_"]
        }
      }
    }
  }
  "/api/knowledge/reranker/current": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
      }
    }
  }
  "/api/knowledge/reranker/local-models": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
      }
    }
  }
  "/api/knowledge/reranker/switch": {
    post: {
      requestBody: {
        "application/json": components['schemas']["RerankerSwitchRequest"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/knowledge/source": {
    get: {
      parameters: {
        query: {
          filename: string
        }
      }
      responses: {
        "200": {
          "application/json": unknown
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/mcp/permissions": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
      }
    }
  }
  "/api/mcp/servers": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
      }
    }
  }
  "/api/mcp/servers/refresh": {
    post: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
      }
    }
  }
  "/api/mcp/servers/{server_id}": {
    patch: {
      parameters: {
        path: {
          server_id: string
        }
      }
      requestBody: {
        "application/json": components['schemas']["McpServerUpdatePayload"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
    delete: {
      parameters: {
        path: {
          server_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/mcp/tools": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
      }
    }
  }
  "/api/mcp/tools/{tool_id}": {
    patch: {
      parameters: {
        path: {
          tool_id: string
        }
      }
      requestBody: {
        "application/json": components['schemas']["McpToolUpdatePayload"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
    delete: {
      parameters: {
        path: {
          tool_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/memory/create": {
    post: {
      requestBody: {
        "application/json": components['schemas']["MemoryCreate"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/memory/list": {
    get: {
      parameters: {
        query: {
          status?: string | null
          type?: string | null
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/memory/today": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
      }
    }
  }
  "/api/memory/{memory_id}": {
    get: {
      parameters: {
        path: {
          memory_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
    put: {
      parameters: {
        path: {
          memory_id: string
        }
      }
      requestBody: {
        "application/json": components['schemas']["MemoryUpdate"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
    delete: {
      parameters: {
        path: {
          memory_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/memory/{memory_id}/archive": {
    post: {
      parameters: {
        path: {
          memory_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/memory/{memory_id}/complete": {
    post: {
      parameters: {
        path: {
          memory_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/memory/{memory_id}/postpone": {
    post: {
      parameters: {
        path: {
          memory_id: string
        }
      }
      requestBody: {
        "application/json": components['schemas']["MemoryPostpone"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/memory/{memory_id}/review-question": {
    get: {
      parameters: {
        path: {
          memory_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/memory/{memory_id}/reviewed": {
    post: {
      parameters: {
        path: {
          memory_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/model-config/create": {
    post: {
      requestBody: {
        "application/json": components['schemas']["ModelConfigCreate"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/model-config/default": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
      }
    }
  }
  "/api/model-config/list": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
      }
    }
  }
  "/api/model-config/ollama/models": {
    get: {
      parameters: {
        query: {
          base_url?: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/model-config/system-default": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
      }
    }
  }
  "/api/model-config/system-default/test": {
    post: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
      }
    }
  }
  "/api/model-config/test": {
    post: {
      requestBody: {
        "application/json": components['schemas']["ModelConfigTestRequest"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/model-config/{config_id}": {
    put: {
      parameters: {
        path: {
          config_id: string
        }
      }
      requestBody: {
        "application/json": components['schemas']["ModelConfigUpdate"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
    delete: {
      parameters: {
        path: {
          config_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/model-config/{config_id}/set-default": {
    post: {
      parameters: {
        path: {
          config_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/model-config/{config_id}/test": {
    post: {
      parameters: {
        path: {
          config_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/music/access": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_MusicAccess_"]
        }
      }
    }
  }
  "/api/music/access/{scope}": {
    put: {
      parameters: {
        path: {
          scope: "project" | "resources"
        }
      }
      requestBody: {
        "application/json": components['schemas']["MusicConsent"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_MusicAccess_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
    delete: {
      parameters: {
        path: {
          scope: "project" | "resources"
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_MusicAccess_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/music/arrangement/execute": {
    post: {
      requestBody: {
        "application/json": components['schemas']["ArrangementExecution"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_ArrangementResult_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/music/chat/confirm": {
    post: {
      requestBody: {
        "application/json": components['schemas']["MusicChatConfirmation"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_MusicChatAnswer_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/music/chat/preview": {
    post: {
      requestBody: {
        "application/json": components['schemas']["MusicChatSelection"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_MusicChatPreview_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/music/project": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_MusicProject_"]
        }
      }
    }
  }
  "/api/music/project/isolated-export": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_IsolatedExport_"]
        }
      }
    }
  }
  "/api/music/resources": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_MusicResources_"]
        }
      }
    }
  }
  "/api/note-template/create": {
    post: {
      requestBody: {
        "application/json": components['schemas']["NoteTemplateCreate"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/note-template/list": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
      }
    }
  }
  "/api/note-template/reorder": {
    put: {
      requestBody: {
        "application/json": components['schemas']["NoteTemplateReorder"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/note-template/{template_id}": {
    put: {
      parameters: {
        path: {
          template_id: string
        }
      }
      requestBody: {
        "application/json": components['schemas']["NoteTemplateUpdate"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
    delete: {
      parameters: {
        path: {
          template_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/note/assist/stream": {
    post: {
      requestBody: {
        "application/json": components['schemas']["AssistRequest"]
      }
      responses: {
        "200": {
          "text/event-stream": string
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/note/autocomplete": {
    post: {
      requestBody: {
        "application/json": components['schemas']["AutocompleteRequest"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/note/batch/category": {
    put: {
      requestBody: {
        "application/json": components['schemas']["BatchCategoryRequest"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/note/batch/delete": {
    post: {
      requestBody: {
        "application/json": components['schemas']["BatchIdsRequest"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/note/batch/download": {
    post: {
      requestBody: {
        "application/json": components['schemas']["BatchIdsRequest"]
      }
      responses: {
        "200": {
          "application/json": unknown
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/note/batch/pin": {
    put: {
      requestBody: {
        "application/json": components['schemas']["BatchPinRequest"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/note/category/{category}": {
    delete: {
      parameters: {
        path: {
          category: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/note/create": {
    post: {
      requestBody: {
        "application/json": components['schemas']["NoteCreate"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_NoteResponse_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/note/list": {
    get: {
      parameters: {
        query: {
          category?: string
          page?: number
          page_size?: number
          sort_by?: string
          tag?: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_NoteListResponse_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/note/search": {
    get: {
      parameters: {
        query: {
          q: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_NoteListResponse_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/note/stats": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
      }
    }
  }
  "/api/note/{note_id}": {
    get: {
      parameters: {
        path: {
          note_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_NoteResponse_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
    put: {
      parameters: {
        path: {
          note_id: string
        }
      }
      requestBody: {
        "application/json": components['schemas']["NoteUpdate"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_NoteResponse_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
    delete: {
      parameters: {
        path: {
          note_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/note/{note_id}/auto-tag": {
    post: {
      parameters: {
        path: {
          note_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/note/{note_id}/download": {
    get: {
      parameters: {
        path: {
          note_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
          "text/markdown": string
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/note/{note_id}/export": {
    get: {
      parameters: {
        path: {
          note_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/note/{note_id}/pin": {
    put: {
      parameters: {
        path: {
          note_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_NoteResponse_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/note/{note_id}/related": {
    get: {
      parameters: {
        path: {
          note_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/skills/catalog": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/skills/drafts": {
    post: {
      requestBody: {
        "application/json": components['schemas']["SkillDraftCreate"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "201": {
          "application/json": components['schemas']["ApiResponse_SkillDetailResponse_"]
        }
        "400": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "404": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "409": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/skills/imports": {
    post: {
      requestBody: {
        "multipart/form-data": components['schemas']["Body_import_skill_package_api_skills_imports_post"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "202": {
          "application/json": components['schemas']["ApiResponse_SkillImportResponse_"]
        }
        "400": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "404": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "409": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "413": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "415": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/skills/imports/{import_id}": {
    get: {
      parameters: {
        path: {
          import_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/skills/imports/{import_id}/approve": {
    post: {
      parameters: {
        path: {
          import_id: string
        }
      }
      requestBody: {
        "application/json": components['schemas']["SkillImportApproveRequest"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "400": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "404": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "409": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/skills/{identifier}/authorization": {
    get: {
      parameters: {
        path: {
          identifier: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
    post: {
      parameters: {
        path: {
          identifier: string
        }
      }
      requestBody: {
        "application/json": components['schemas']["SkillGrantRequest"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/skills/{identifier}/authorization/{grant_id}/{decision}": {
    post: {
      parameters: {
        path: {
          decision: string
          grant_id: string
          identifier: string
        }
      }
      requestBody: {
        "application/json": components['schemas']["SkillGrantDecision"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/skills/{skill_id}": {
    get: {
      parameters: {
        path: {
          skill_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
    delete: {
      parameters: {
        path: {
          skill_id: string
        }
      }
      requestBody: {
        "application/json": components['schemas']["SkillArchiveRequest"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "400": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "404": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "409": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/skills/{skill_id}/draft": {
    put: {
      parameters: {
        path: {
          skill_id: string
        }
      }
      requestBody: {
        "application/json": components['schemas']["SkillDraftUpdate"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "400": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "404": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "409": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/skills/{skill_id}/publish": {
    post: {
      parameters: {
        path: {
          skill_id: string
        }
      }
      requestBody: {
        "application/json": components['schemas']["SkillPublishRequest"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "400": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "404": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "409": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/skills/{skill_id}/resources": {
    get: {
      parameters: {
        path: {
          skill_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/skills/{skill_id}/resources/{resource_path}": {
    get: {
      parameters: {
        path: {
          resource_path: string
          skill_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/skills/{skill_id}/rollback": {
    post: {
      parameters: {
        path: {
          skill_id: string
        }
      }
      requestBody: {
        "application/json": components['schemas']["SkillRollbackRequest"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "400": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "404": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "409": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/skills/{skill_id}/settings": {
    patch: {
      parameters: {
        path: {
          skill_id: string
        }
      }
      requestBody: {
        "application/json": components['schemas']["SkillSettingsUpdate"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "400": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "404": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "409": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/skills/{skill_id}/versions": {
    get: {
      parameters: {
        path: {
          skill_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/skills/{skill_id}/versions/{version_id}/activate": {
    post: {
      parameters: {
        path: {
          skill_id: string
          version_id: string
        }
      }
      requestBody: {
        "application/json": components['schemas']["SkillActivateRequest"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "400": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "404": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "409": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/skills/{skill_id}/versions/{version_id}/export": {
    get: {
      parameters: {
        path: {
          skill_id: string
          version_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
        "503": {
          "application/json": components['schemas']["ApiResponse_NoneType_"]
        }
      }
    }
  }
  "/api/tools": {
    post: {
      requestBody: {
        "application/json": components['schemas']["ToolPayload"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/tools/catalog": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
      }
    }
  }
  "/api/tools/{tool_id}": {
    put: {
      parameters: {
        path: {
          tool_id: string
        }
      }
      requestBody: {
        "application/json": components['schemas']["ToolPayload"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
    delete: {
      parameters: {
        path: {
          tool_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/translate/dialogue/stream": {
    post: {
      requestBody: {
        "application/json": components['schemas']["DialogueTranslateRequest"]
      }
      responses: {
        "200": {
          "text/event-stream": string
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/user/audit": {
    get: {
      parameters: {
        query: {
          action?: string | null
          correlation_id?: string | null
          limit?: number
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/user/detail": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
      }
    }
  }
  "/api/user/grants": {
    post: {
      requestBody: {
        "application/json": components['schemas']["GrantPayload"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/user/grants/{grant_id}/approve": {
    post: {
      parameters: {
        path: {
          grant_id: string
        }
      }
      requestBody: {
        "application/json": components['schemas']["GrantDecisionPayload"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/user/grants/{grant_id}/revoke": {
    post: {
      parameters: {
        path: {
          grant_id: string
        }
      }
      requestBody: {
        "application/json": components['schemas']["GrantDecisionPayload"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/user/login": {
    post: {
      requestBody: {
        "application/json": components['schemas']["LoginPayload"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/user/logout": {
    post: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/user/refresh-token": {
    post: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/user/register": {
    post: {
      requestBody: {
        "application/json": components['schemas']["RegisterPayload"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/user/reset-password": {
    post: {
      requestBody: {
        "application/json": components['schemas']["PasswordPayload"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/user/sessions": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
      }
    }
  }
  "/api/user/sessions/{session_id}/revoke": {
    post: {
      parameters: {
        path: {
          session_id: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/user/update": {
    put: {
      requestBody: {
        "application/json": components['schemas']["ProfilePayload"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/api/workbench": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_WorkbenchResponse_"]
        }
      }
    }
    put: {
      requestBody: {
        "application/json": components['schemas']["WorkbenchConfig"]
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_WorkbenchResponse_"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
  "/health/live": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
      }
    }
  }
  "/health/ready": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
      }
    }
  }
  "/health/runner": {
    get: {
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_Any_"]
        }
      }
    }
  }
  "/hello/{name}": {
    get: {
      parameters: {
        path: {
          name: string
        }
      }
      responses: {
        "200": {
          "application/json": components['schemas']["ApiResponse_dict_str__str__"]
        }
        "422": {
          "application/json": components['schemas']["HTTPValidationError"]
        }
      }
    }
  }
}

export interface components {
  schemas: {
    ApiResponse_Any_: {
      code?: number | string
      correlation_id?: string | null
      data?: unknown
      message?: string
    }
    ApiResponse_ArrangementResult_: {
      code?: number | string
      correlation_id?: string | null
      data?: components['schemas']["ArrangementResult"] | null
      message?: string
    }
    ApiResponse_DeleteMessageResponse_: {
      code?: number | string
      correlation_id?: string | null
      data?: components['schemas']["DeleteMessageResponse"] | null
      message?: string
    }
    ApiResponse_DocumentChunksResponse_: {
      code?: number | string
      correlation_id?: string | null
      data?: components['schemas']["DocumentChunksResponse"] | null
      message?: string
    }
    ApiResponse_IsolatedExport_: {
      code?: number | string
      correlation_id?: string | null
      data?: components['schemas']["IsolatedExport"] | null
      message?: string
    }
    ApiResponse_KnowledgeDocumentDetail_: {
      code?: number | string
      correlation_id?: string | null
      data?: components['schemas']["KnowledgeDocumentDetail"] | null
      message?: string
    }
    ApiResponse_KnowledgeListResponse_: {
      code?: number | string
      correlation_id?: string | null
      data?: components['schemas']["KnowledgeListResponse"] | null
      message?: string
    }
    ApiResponse_MD5ListResponse_: {
      code?: number | string
      correlation_id?: string | null
      data?: components['schemas']["MD5ListResponse"] | null
      message?: string
    }
    ApiResponse_MD5Record_: {
      code?: number | string
      correlation_id?: string | null
      data?: components['schemas']["MD5Record"] | null
      message?: string
    }
    ApiResponse_MusicAccess_: {
      code?: number | string
      correlation_id?: string | null
      data?: components['schemas']["MusicAccess"] | null
      message?: string
    }
    ApiResponse_MusicChatAnswer_: {
      code?: number | string
      correlation_id?: string | null
      data?: components['schemas']["MusicChatAnswer"] | null
      message?: string
    }
    ApiResponse_MusicChatPreview_: {
      code?: number | string
      correlation_id?: string | null
      data?: components['schemas']["MusicChatPreview"] | null
      message?: string
    }
    ApiResponse_MusicProject_: {
      code?: number | string
      correlation_id?: string | null
      data?: components['schemas']["MusicProject"] | null
      message?: string
    }
    ApiResponse_MusicResources_: {
      code?: number | string
      correlation_id?: string | null
      data?: components['schemas']["MusicResources"] | null
      message?: string
    }
    ApiResponse_NoneType_: {
      code?: number | string
      correlation_id?: string | null
      data?: null
      message?: string
    }
    ApiResponse_NoteListResponse_: {
      code?: number | string
      correlation_id?: string | null
      data?: components['schemas']["NoteListResponse"] | null
      message?: string
    }
    ApiResponse_NoteResponse_: {
      code?: number | string
      correlation_id?: string | null
      data?: components['schemas']["NoteResponse"] | null
      message?: string
    }
    ApiResponse_RAGResponse_: {
      code?: number | string
      correlation_id?: string | null
      data?: components['schemas']["RAGResponse"] | null
      message?: string
    }
    ApiResponse_RagStatus_: {
      code?: number | string
      correlation_id?: string | null
      data?: components['schemas']["RagStatus"] | null
      message?: string
    }
    ApiResponse_ReorderResponse_: {
      code?: number | string
      correlation_id?: string | null
      data?: components['schemas']["ReorderResponse"] | null
      message?: string
    }
    ApiResponse_SessionMessagesResponse_: {
      code?: number | string
      correlation_id?: string | null
      data?: components['schemas']["SessionMessagesResponse"] | null
      message?: string
    }
    ApiResponse_SessionResponse_: {
      code?: number | string
      correlation_id?: string | null
      data?: components['schemas']["SessionResponse"] | null
      message?: string
    }
    ApiResponse_SkillCatalogResponse_: {
      code?: number | string
      correlation_id?: string | null
      data?: components['schemas']["SkillCatalogResponse"] | null
      message?: string
    }
    ApiResponse_SkillDetailResponse_: {
      code?: number | string
      correlation_id?: string | null
      data?: components['schemas']["SkillDetailResponse"] | null
      message?: string
    }
    ApiResponse_SkillImportResponse_: {
      code?: number | string
      correlation_id?: string | null
      data?: components['schemas']["SkillImportResponse"] | null
      message?: string
    }
    ApiResponse_SkillVersionsResponse_: {
      code?: number | string
      correlation_id?: string | null
      data?: components['schemas']["SkillVersionsResponse"] | null
      message?: string
    }
    ApiResponse_WorkbenchResponse_: {
      code?: number | string
      correlation_id?: string | null
      data?: components['schemas']["WorkbenchResponse"] | null
      message?: string
    }
    ApiResponse_dict_str__str__: {
      code?: number | string
      correlation_id?: string | null
      data?: Record<string, string> | null
      message?: string
    }
    ApiResponse_list_dict__: {
      code?: number | string
      correlation_id?: string | null
      data?: Record<string, unknown>[] | null
      message?: string
    }
    ApiResponse_object_: {
      code?: number | string
      correlation_id?: string | null
      data?: unknown | null
      message?: string
    }
    ArrangementDraft: {
      amount: number
      end_bar: number
      operation: "velocity" | "transpose" | "echo" | "pulse"
      start_bar: number
      track: number
    }
    ArrangementExecution: {
      confirm: "create_isolated_arrangement"
      preview_id: string
    }
    ArrangementPreset: {
      end_bar: number
      operation: "velocity" | "transpose" | "echo" | "pulse"
      start_bar: number
      track: number
    }
    ArrangementPreview: {
      added_notes: number
      changed_notes: number
      cubase_applied: false
      draft: components['schemas']["ArrangementDraft"]
      expires_at: string
      iteration_revision: number
      preview_id: string
      project_revision: number
      scope: "isolated_arrangement"
      total_notes: number
      tracks: number
    }
    ArrangementResult: {
      added_notes: number
      audited: true
      changed_notes: number
      cubase_applied: false
      draft: components['schemas']["ArrangementDraft"]
      iteration_revision: number
      project_revision: number
      run_id: string
      scope: "isolated_arrangement"
      total_notes: number
      tracks: number
    }
    AssistRequest: {
      action?: string
      content: string
    }
    AudioSpec: {
      bit_depth: number
      ppq: number
      sample_rate: number
    }
    AutocompleteRequest: {
      context: string
    }
    BatchCategoryRequest: {
      category: string
      ids: string[]
    }
    BatchIdsRequest: {
      ids: string[]
    }
    BatchPinRequest: {
      ids: string[]
      is_pinned: boolean
    }
    Body_add_vector_multiple_api_knowledge_add_multiple_post: {
      files: string[]
    }
    Body_add_vector_multiple_stream_api_knowledge_add_multiple_stream_post: {
      files: string[]
    }
    Body_add_vector_single_api_knowledge_add_single_post: {
      file: string
    }
    Body_import_skill_package_api_skills_imports_post: {
      file: string
    }
    ChatMessageResponse: {
      content: string
      created_at?: string | null
      id: number
      role: string
    }
    ChunkDetail: {
      chunk_id: string
      content: string
      images?: string[]
      index: number
      page?: number | null
    }
    ChunkInfo: {
      chunk_id: string
      content: string
      images?: string[]
      index: number
      metadata: Record<string, unknown>
    }
    ConfirmActionRequest: {
      confirmed?: boolean
      pending_action_id: string
      session_id?: string | null
    }
    ContextSettings: {
      max_tokens?: number | null
      mode?: string
      recent_turns?: number | null
    }
    CubaseStatus: {
      protected: boolean | null
    }
    DeleteMessageResponse: {
      deleted_ids: number[]
      session_id: string
    }
    DialogueTranslateRequest: {
      custom_instruction?: string | null
      event?: "translation.requested"
      fast_mode?: boolean
      language_a: string
      language_b: string
      model_config_id?: string | null
      text: string
    }
    DocumentChunksResponse: {
      chunks: components['schemas']["ChunkInfo"][]
      filename: string
      total_chunks: number
    }
    EmbeddingSwitchRequest: {
      base_url?: string | null
      model_name: string
      model_type?: string
      provider?: string
    }
    GenerationStatus: {
      active: string | null
      chunks: number
      staging: string | null
    }
    GpuUsage: {
      load_percent: number
      total_mib: number
      used_mib: number
    }
    GrantDecisionPayload: {
      expected_content_digest: string
      expected_policy_revision: number
      expected_subject_revision: number
      reason?: string
    }
    GrantPayload: {
      effective_at?: string | null
      expires_at?: string | null
      grant: Record<string, unknown>
      policy_revision?: number
      reason: string
      subject_revision?: number
      target_id: string
      target_type: string
    }
    Grid: {
      pickup_beats?: number
      sections?: components['schemas']["Section"][]
      tempo_events: components['schemas']["Tempo"][]
      time_signatures: components['schemas']["Signature"][]
      total_bars: number
    }
    HTTPValidationError: {
      detail?: components['schemas']["ValidationError"][]
    }
    IndexConfig: {
      chunk_overlap?: number
      chunk_size?: number
      parser_version?: string
      schema_version?: number
      splitter?: string
    }
    IndexUpdate: {
      config: components['schemas']["IndexConfig"]
      expected_revision?: number | null
    }
    IsolatedExport: {
      actual_notes: number
      cubase_applied: false
      exact_tracks: number
      export_ppq: number
      iteration_revision: number
      nominal_notes: number
      ok: boolean
      project_revision: number
      scope: "isolated_midi"
      tracks: number
    }
    Iteration: {
      clipped_samples: number
      cubase_applied: false
      cubase_validated: boolean
      end_bar: number
      lufs_integrated: number | null
      notes: number
      revision: number
      start_bar: number
      tracks: number
      trimmed_notes: number
      true_peak_db: number
      vocal_mixed: boolean
      vocal_render: "rendered" | "skipped" | "blocked" | "failed"
    }
    JobLimits: {
      jobs: number
      realtime: boolean
      threads_per_job: number
    }
    KnowledgeDocument: {
      chunk_count: number
      created_at?: string | null
      embedding_base_url?: string | null
      embedding_model?: string | null
      embedding_provider?: string | null
      embedding_type?: string | null
      error_message?: string | null
      file_ext?: string | null
      file_size?: number | null
      filename: string
      id: string
      md5?: string | null
      mime_type?: string | null
      original_filename?: string | null
      preview: string
      status?: string | null
      updated_at?: string | null
      user_id?: string | null
    }
    KnowledgeDocumentDetail: {
      chunk_count: number
      chunks?: components['schemas']["ChunkDetail"][]
      content: string
      created_at?: string | null
      filename: string
      id: string
      images?: string[]
      user_id?: string | null
    }
    KnowledgeListResponse: {
      documents: components['schemas']["KnowledgeDocument"][]
      total_count: number
    }
    LoginPayload: {
      email?: string | null
      identifier?: string | null
      password: string
      username?: string | null
    }
    MD5ListResponse: {
      records: components['schemas']["MD5Record"][]
      total_count: number
    }
    MD5Record: {
      filename?: string | null
      md5: string
      original_filename?: string | null
      upload_time?: string | null
    }
    McpServerUpdatePayload: {
      description?: string | null
      enabled?: boolean | null
      label?: string | null
      url?: string | null
    }
    McpToolUpdatePayload: {
      description?: string | null
      enabled?: boolean | null
      label?: string | null
      max_output_chars?: number | null
      requires_confirmation?: boolean | null
      risk_level?: string | null
      timeout_seconds?: number | null
    }
    MemoryCreate: {
      content?: string | null
      due_at?: string | null
      metadata_json?: string | null
      priority?: string
      remind_at?: string | null
      source_id?: string | null
      source_type?: string
      title: string
      type?: string
    }
    MemoryPostpone: {
      days?: number
    }
    MemoryUpdate: {
      content?: string | null
      due_at?: string | null
      metadata_json?: string | null
      priority?: string | null
      remind_at?: string | null
      status?: string | null
      title?: string | null
      type?: string | null
    }
    ModelConfigCreate: {
      api_key?: string | null
      base_url?: string
      is_active?: boolean
      is_default?: boolean
      model_name?: string
      model_type: string
      provider?: string
    }
    ModelConfigTestRequest: {
      api_key?: string | null
      base_url?: string
      is_active?: boolean
      is_default?: boolean
      model_name?: string
      model_type: string
      provider?: string
    }
    ModelConfigUpdate: {
      api_key?: string | null
      base_url?: string | null
      is_active?: boolean | null
      is_default?: boolean | null
      model_name?: string | null
      model_type?: string | null
      provider?: string | null
    }
    ModuleDefinition: {
      dependencies?: string[]
      events?: string[]
      execution?: "request" | "stream" | "worker"
      id: "chat" | "translate" | "sessions" | "skills" | "tools" | "memory" | "notes" | "knowledge" | "music"
      jobs?: string[]
      route: string
      scope?: "user" | "admin-managed"
      steps?: string[]
      tools?: string[]
      version?: number
    }
    MusicAccess: {
      project: components['schemas']["Permission"]
      resources: components['schemas']["Permission"]
    }
    MusicChatAnswer: {
      arrangement?: components['schemas']["ArrangementPreview"] | null
      text?: string | null
    }
    MusicChatConfirmation: {
      confirm: "send_once"
      language: "zh" | "en"
      model_config_id: string
      preset?: components['schemas']["ArrangementPreset"] | null
      purpose: "analysis" | "arrangement"
      revision: number
      session_id: string | null
      token: string
    }
    MusicChatPreview: {
      expires_in: number
      model_name: string
      origin: string
      prompt: string
      provider: string
      token: string
    }
    MusicChatSelection: {
      language: "zh" | "en"
      model_config_id: string
      preset?: components['schemas']["ArrangementPreset"] | null
      purpose: "analysis" | "arrangement"
      revision: number
      session_id: string | null
    }
    MusicConsent: {
      confirmation_token: string
    }
    MusicProject: {
      alias: string
      arrangement_available?: boolean
      asset_count: number
      audio_spec?: components['schemas']["AudioSpec"] | null
      captured_at?: string
      grid_summary?: components['schemas']["Grid"] | null
      isolated_export_available: boolean
      latest_iteration?: components['schemas']["Iteration"] | null
      part_adoptions: components['schemas']["Part"][]
      revision: number
      track_count: number
      workflow?: "original" | "transcription" | null
    }
    MusicResources: {
      available_mib: number
      captured_at?: string
      cpu_percent: number
      cubase: components['schemas']["CubaseStatus"][]
      effective: components['schemas']["JobLimits"]
      gpu: components['schemas']["GpuUsage"][] | null
      logical_processors: number | null
      total_mib: number
    }
    NoteCreate: {
      category?: string | null
      content: string
      tags?: string[] | null
      title: string
    }
    NoteListResponse: {
      notes: components['schemas']["NoteResponse"][]
      total_count: number
    }
    NoteResponse: {
      category?: string | null
      content: string
      created_at?: string | null
      id: string
      is_pinned?: boolean
      tags?: string[] | null
      title: string
      updated_at?: string | null
      user_id: string
    }
    NoteTemplateCreate: {
      category?: string
      content?: string
      icon?: string
      name: string
      tags?: string[]
      title?: string
    }
    NoteTemplateReorder: {
      ids: string[]
    }
    NoteTemplateUpdate: {
      category?: string | null
      content?: string | null
      icon?: string | null
      name?: string | null
      tags?: string[] | null
      title?: string | null
    }
    NoteUpdate: {
      category?: string | null
      content?: string | null
      is_pinned?: boolean | null
      tags?: string[] | null
      title?: string | null
    }
    Part: {
      part_name: string
      pending_count: number
      status: "confirmed" | "needs_review" | "candidate"
      version: string
    }
    PasswordPayload: {
      confirm_password: string
      new_password: string
      old_password: string
    }
    Permission: {
      alias?: string | null
      available: boolean
      confirmation_token?: string | null
      granted: boolean
      includes_isolated_export?: boolean
    }
    ProfilePayload: {
      avatar?: string | null
      bio?: string | null
      gender?: string | null
      telephone?: string | null
      username?: string | null
    }
    QueryConfig: {
      bm25?: boolean
      hyde?: boolean
      hyde_model?: string
      hyde_model_digest?: string | null
      notes?: boolean
      rerank?: boolean
      reranker_model?: string
      reranker_model_digest?: string | null
      schema_version?: number
      source_ids?: string[]
      top_k?: number
    }
    QueryRequest: {
      context?: components['schemas']["ContextSettings"] | null
      model_config_id?: string | null
      prompt_type?: string | null
      query: string
      rag_retrieval?: components['schemas']["RagRetrievalSettings"] | null
      session_id?: string | null
      skill_ids?: string[] | null
      tool_ids?: string[] | null
    }
    QueryUpdate: {
      config: components['schemas']["QueryConfig"]
      expected_revision?: number | null
    }
    RAGRequest: {
      query: string
    }
    RAGResponse: {
      response: string
    }
    RagRetrievalSettings: {
      knowledge_k?: number | null
      mode?: string
      note_k?: number | null
      summary_k?: number | null
    }
    RagStatus: {
      error_code: string | null
      generations: Record<string, components['schemas']["GenerationStatus"]>
      index_config: components['schemas']["IndexConfig"]
      job_id: string | null
      job_status: string | null
      query_config: components['schemas']["QueryConfig"]
      query_revision: number
      revision: number
      status: "uninitialized" | "queued" | "building" | "ready" | "failed"
    }
    RegenerateRequest: {
      context?: components['schemas']["ContextSettings"] | null
      model_config_id?: string | null
      prompt_type?: string | null
      rag_retrieval?: components['schemas']["RagRetrievalSettings"] | null
      skill_ids?: string[] | null
      tool_ids?: string[] | null
    }
    RegisterPayload: {
      bio?: string | null
      confirm_password: string
      email: string
      gender?: string | null
      password: string
      telephone?: string | null
      username: string
    }
    ReorderRequest: {
      documents: string[]
      query: string
    }
    ReorderResponse: {
      documents: Record<string, unknown>[]
    }
    RerankerSwitchRequest: {
      batch_size?: number
      device?: string
      max_length?: number
      min_weight_mb?: number
      model_name: string
      model_path: string
      provider?: string
      revision?: string
      torch_dtype?: string
      trust_remote_code?: boolean
    }
    Section: {
      bar: number
      beat: number
      name: string
    }
    SessionMessagesResponse: {
      messages: components['schemas']["ChatMessageResponse"][]
      session_id: string
    }
    SessionResponse: {
      history: unknown[][]
      session_id: string
    }
    Signature: {
      bar: number
      denominator: 1 | 2 | 4 | 8 | 16 | 32
      numerator: number
    }
    SkillActivateRequest: {
      expected_revision: number
    }
    SkillArchiveRequest: {
      expected_revision: number
    }
    SkillCatalogItem: {
      always_on: boolean
      compatibility: components['schemas']["SkillCompatibilityResponse"]
      description: string
      digest: string
      enabled: boolean
      id: string
      is_default: boolean
      label: string
      name: string
      order: number
      origin: Record<string, unknown>
      revision: number
      routable: boolean
      routing_examples: Record<string, string[]>
      skill_id: string
      status: string
      tool_ids: string[]
      updated_at?: string | null
      version: number
      visibility: string
    }
    SkillCatalogResponse: {
      allowed_actions?: string[]
      default_skill_ids: string[]
      default_tool_ids: string[]
      revision: number
      skills: components['schemas']["SkillCatalogItem"][]
      tools: Record<string, unknown>[]
    }
    SkillCompatibilityResponse: {
      format_compatible: boolean
      level: string
      reasons?: string[]
      runtime_ready: boolean
    }
    SkillDetailResponse: {
      allowed_actions: string[]
      always_on: boolean
      capability_grants?: Record<string, unknown>
      compatibility: components['schemas']["SkillCompatibilityResponse"]
      created_at?: string | null
      default: boolean
      description: string
      digest: string
      enabled: boolean
      frontmatter: Record<string, unknown>
      id: string
      installation_state: "enabled" | "disabled" | "installed_disabled"
      instructions: string
      label: string
      name: string
      order: number
      origin: Record<string, unknown>
      resources: components['schemas']["SkillResourceResponse"][]
      revision: number
      routable: boolean
      routing_examples: Record<string, string[]>
      skill_id: string
      status: string
      tools: string[]
      updated_at?: string | null
      version: number
      version_id: string
      visibility: string
    }
    SkillDraftCreate: {
      description: string
      display_name?: string | null
      frontmatter?: Record<string, unknown>
      instructions?: string
      name: string
      resources?: components['schemas']["SkillResourceInput"][]
      version_note?: string
    }
    SkillDraftUpdate: {
      description: string
      display_name?: string | null
      expected_revision: number
      frontmatter?: Record<string, unknown>
      instructions?: string
      name: string
      resource_changes?: components['schemas']["SkillResourceChanges"] | null
      resources?: components['schemas']["SkillResourceInput"][] | null
      version_note?: string
    }
    SkillGrantDecision: {
      expected_content_digest: string
      expected_policy_revision: number
      expected_subject_revision: number
      reason: string
    }
    SkillGrantRequest: {
      expected_revision: number
      expires_at?: string | null
      reason: string
    }
    SkillImportApproveRequest: {
      always_on?: boolean
      default?: boolean
      enabled?: boolean
      expected_digest: string
      expected_revision: number
      order?: number
      routable?: boolean
      routing_examples?: Record<string, string[]>
      tools?: string[]
      visibility?: "public" | "private"
    }
    SkillImportResponse: {
      compatibility?: components['schemas']["SkillCompatibilityResponse"] | null
      created_at?: string | null
      diagnostics?: Record<string, unknown>[]
      digest?: string | null
      id: string
      name?: string | null
      revision?: number | null
      status: string
      updated_at?: string | null
    }
    SkillPublishRequest: {
      always_on?: boolean
      default?: boolean
      enabled?: boolean
      expected_revision: number
      order?: number
      routable?: boolean
      routing_examples?: Record<string, string[]>
      tools?: string[]
      visibility?: "public" | "private"
    }
    SkillResourceChanges: {
      delete?: string[]
      upsert?: components['schemas']["SkillResourceInput"][]
    }
    SkillResourceInput: {
      content_base64?: string
      path: string
    }
    SkillResourceResponse: {
      executable?: boolean
      kind: string
      path: string
      sha256: string
      size: number
    }
    SkillRollbackRequest: {
      expected_revision: number
      version_id?: string | null
    }
    SkillSettingsUpdate: {
      always_on?: boolean | null
      default?: boolean | null
      enabled?: boolean | null
      expected_revision: number
      order?: number | null
      routable?: boolean | null
      routing_examples?: Record<string, string[]> | null
      tools?: string[] | null
      visibility?: "public" | "private" | null
    }
    SkillVersionResponse: {
      active: boolean
      created_at?: string | null
      digest: string
      id: string
      origin: Record<string, unknown>
      status: string
      version: number
      version_note: string
    }
    SkillVersionsResponse: {
      versions: components['schemas']["SkillVersionResponse"][]
    }
    Tempo: {
      bar: number
      beat: number
      bpm: number
    }
    ToolPayload: {
      category?: string
      default?: boolean
      description: string
      id: string
      instructions?: string
      label: string
      max_output_chars?: number
      order?: number
      requires_confirmation?: boolean
      risk_level?: string
      timeout_seconds?: number
      visibility?: string
    }
    ValidationError: {
      loc: (string | number)[]
      msg: string
      type: string
    }
    WorkbenchConfig: {
      confirmation?: "confirm" | "block"
      default_model_id?: string | null
      disabled?: ("chat" | "translate" | "sessions" | "skills" | "tools" | "memory" | "notes" | "knowledge" | "music")[]
      doki_rag_mcp?: boolean
      hidden?: ("chat" | "translate" | "sessions" | "skills" | "tools" | "memory" | "notes" | "knowledge" | "music")[]
      home?: "chat" | "translate" | "sessions" | "skills" | "tools" | "memory" | "notes" | "knowledge" | "music"
      mcp_tools?: boolean
      note_tools?: boolean
      order?: ("chat" | "translate" | "sessions" | "skills" | "tools" | "memory" | "notes" | "knowledge" | "music")[]
      retrieval_tool?: boolean
      translation_glossary?: string
      workspace_prompt?: string
    }
    WorkbenchResponse: {
      config: components['schemas']["WorkbenchConfig"]
      local_connector_available: boolean
      modules: components['schemas']["ModuleDefinition"][]
    }
  }
}

export type ApiPath = keyof paths
