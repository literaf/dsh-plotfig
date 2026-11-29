import type { Composition, GenerateInput } from './types.js'

export interface AssistantContext { itemIds: string[]; compositionId?: string; layerIds?: string[] }
export interface AssistantSubmission {
  requestId: string
  message: string
  selection?: AssistantContext
  options?: Partial<Pick<GenerateInput, 'model' | 'size' | 'aspectRatio' | 'style' | 'transparent'>>
}
export interface AssistantConfirmation {
  imageId: string
  maxImages: number
  prompt: string
  size: string
  credits: number
  requestId: string
}
export interface AssistantMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  createdAt: string
  status?: 'thinking' | 'running' | 'confirmation' | 'done' | 'error' | 'cancelled'
  owner?: string
  model?: string
  selection?: AssistantContext
  action?: string
  itemIds?: string[]
  compositionId?: string
  confirmation?: AssistantConfirmation
  export?: { id: string; format: 'png' | 'svg' | 'pdf' | 'psd'; version?: number }
  undo?: { before: Composition; version: number }
}
export interface CanvasAssistant { messages: AssistantMessage[] }
export const assistantBusy = (messages: readonly AssistantMessage[]) => messages.some(m => m.status === 'thinking' || m.status === 'running' || m.status === 'confirmation')
