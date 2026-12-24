export function classifyQuick(text: string): 'word' | 'sentence' | null;
export function isSentence(text: string): boolean;
export function isPhraseLike(text: string): boolean;
export function basicDirection(text: string, direction?: string): 'en-zh' | 'zh-en';
