import { baseApi } from './baseApi';

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

export interface ChatConfig {
  defaultModel: string;
  availableModels: string[];
  systemPrompt?: string;
  maxTokens?: number;
  temperature?: number;
}

export interface ChatSendRequest {
  message: string;
  model?: string;
  context?: ChatContext;
}

export interface ChatContext {
  projectId?: string;
  filePath?: string;
  selection?: string;
}

export interface ChatSendResponse {
  id: string;
  role: 'assistant';
  content: string;
  model: string;
  timestamp: number;
  usage?: TokenUsage;
}

export interface TokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface AIModel {
  id: string;
  name: string;
  provider: string;
  contextWindow: number;
  available: boolean;
}

/* ------------------------------------------------------------------ */
/*  API                                                                */
/* ------------------------------------------------------------------ */

const chatApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getChatConfig: builder.query<ChatConfig, void>({
      query: () => '/chat/config',
    }),

    sendMessage: builder.mutation<ChatSendResponse, ChatSendRequest>({
      query: (body) => ({
        url: '/chat/send',
        method: 'POST',
        body,
      }),
    }),

    getModels: builder.query<AIModel[], void>({
      query: () => '/chat/models',
    }),
    saveConversation: builder.mutation<unknown, {
      projectId: string; title: string; messages: Array<{ role: string; content: string }>;
    }>({
      query: ({ projectId, ...body }) => ({
        url: `/projects/${encodeURIComponent(projectId)}/conversations`, method: 'POST', body,
      }),
      extraOptions: { maxRetries: 0 },
    }),
  }),
});

export const {
  useGetChatConfigQuery,
  useGetModelsQuery,
  useSaveConversationMutation,
} = chatApi;
