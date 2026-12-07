// Curated suggestions with results in the bundled offline dictionary.
const englishWords = [
  'serendipity', 'resilience', 'epiphany', 'wanderlust', 'petrichor', 'luminous',
  'euphoria', 'eloquence', 'solitude', 'serenity', 'curiosity', 'melancholy',
  'harmony', 'radiance', 'ethereal', 'reverie', 'whimsical', 'labyrinth',
  'courage', 'gratitude', 'kindred', 'diligence', 'endeavor', 'tranquility',
  'inspiration', 'discovery', 'brilliance', 'compassion', 'nostalgia', 'tenacity',
  'intuition', 'enchantment', 'bloom', 'glimmer', 'boundless', 'cherish',
  'embrace', 'flourish', 'wonder', 'aurora', 'cascade', 'crescendo',
  'mosaic', 'ripple', 'twilight', 'horizon', 'meadow', 'evergreen',
  'sparkle', 'iridescent', 'mellifluous', 'symphony', 'elusive', 'nimble',
  'versatile', 'poise', 'vibrant', 'candid', 'lucid', 'ingenious',
  'graceful', 'sublime', 'resonance', 'fruition', 'aspiration', 'insight',
  'momentum', 'tapestry', 'haven', 'bliss',
];

const chinesePhrases = [
  '恰到好处', '不期而遇', '悠然自得', '别出心裁', '如愿以偿', '赏心悦目',
  '循序渐进', '全神贯注', '随心所欲', '从容不迫', '生机勃勃', '与众不同',
  '精益求精', '锲而不舍', '日新月异', '津津有味', '意味深长', '栩栩如生',
  '井然有序', '恍然大悟', '灵机一动', '引人入胜', '迫不及待', '一目了然',
  '无拘无束', '漫不经心', '如释重负', '潜移默化', '举足轻重', '不言而喻',
  '无与伦比',
];

export type Recommendations = [string, string, string];

export function pickRecommendations(previous: readonly string[] = []): Recommendations {
  const english = englishWords.filter(word => !previous.includes(word));
  const chinese = chinesePhrases.filter(phrase => !previous.includes(phrase));
  const first = english.splice(Math.floor(Math.random() * english.length), 1)[0];
  const second = english[Math.floor(Math.random() * english.length)];
  return [first, second, chinese[Math.floor(Math.random() * chinese.length)]];
}
