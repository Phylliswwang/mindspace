import type {
  CanvasSettings,
  CardType,
  EdgeStyle,
  ImageStyle,
  RelationPreset,
  RelationType,
  TextStyle,
} from './types';

export const APP_NAME = 'MindSpace';
export const APP_VERSION = '1.0.0';
export const FILE_EXTENSION = 'mindspace';
export const HISTORY_LIMIT = 100;
export const AUTOSAVE_DELAY = 900;
export const MIN_NODE_WIDTH = 120;
export const MIN_NODE_HEIGHT = 64;
export const MIN_GROUP_WIDTH = 200;
export const MIN_GROUP_HEIGHT = 140;
export const MAX_IMAGE_DIMENSION = 2560;
export const MAX_IMAGE_BYTES = 30 * 1024 * 1024;

export interface CardTypePreset {
  type: CardType;
  label: string;
  description: string;
  style: TextStyle;
}

const baseTextStyle: TextStyle = {
  background: '#FFFFFF',
  color: '#1F2937',
  fontSize: 15,
  bold: false,
  italic: false,
  align: 'left',
  borderColor: '#E2E8F0',
  borderWidth: 1,
  borderRadius: 12,
  shadow: true,
};

export const DEFAULT_TEXT_STYLE: TextStyle = { ...baseTextStyle };

export const CARD_TYPE_PRESETS: CardTypePreset[] = [
  {
    type: 'normal',
    label: '普通卡片',
    description: '通用的记录卡片',
    style: { ...baseTextStyle },
  },
  {
    type: 'core',
    label: '核心主题',
    description: '突出显示的中心主题',
    style: {
      ...baseTextStyle,
      background: '#4F46E5',
      color: '#FFFFFF',
      borderColor: '#4338CA',
      fontSize: 20,
      bold: true,
      borderRadius: 16,
      align: 'center',
    },
  },
  {
    type: 'subtopic',
    label: '子主题',
    description: '从属于核心主题的分支',
    style: {
      ...baseTextStyle,
      background: '#EEF2FF',
      color: '#312E81',
      borderColor: '#C7D2FE',
      fontSize: 16,
      bold: true,
    },
  },
  {
    type: 'question',
    label: '问题',
    description: '待探究的问题或疑问',
    style: {
      ...baseTextStyle,
      background: '#FFF7ED',
      color: '#9A3412',
      borderColor: '#FDBA74',
    },
  },
  {
    type: 'conclusion',
    label: '结论',
    description: '推理或讨论得出的结论',
    style: {
      ...baseTextStyle,
      background: '#ECFDF5',
      color: '#065F46',
      borderColor: '#6EE7B7',
    },
  },
  {
    type: 'important',
    label: '重要信息',
    description: '需要特别注意的信息',
    style: {
      ...baseTextStyle,
      background: '#FEF2F2',
      color: '#991B1B',
      borderColor: '#FCA5A5',
    },
  },
  {
    type: 'todo',
    label: '待办事项',
    description: '需要执行的任务',
    style: {
      ...baseTextStyle,
      background: '#F0F9FF',
      color: '#075985',
      borderColor: '#7DD3FC',
    },
  },
];

export const CARD_TYPE_MAP: Record<CardType, CardTypePreset> = CARD_TYPE_PRESETS.reduce(
  (acc, item) => {
    acc[item.type] = item;
    return acc;
  },
  {} as Record<CardType, CardTypePreset>,
);

export const RELATION_PRESETS: RelationPreset[] = [
  // 逻辑关系
  { type: 'subordinate', label: '从属关系', category: 'logical', description: 'A 从属于 B' },
  { type: 'inclusion', label: '包含关系', category: 'logical', description: 'A 包含 B' },
  { type: 'parallel', label: '并列关系', category: 'logical', description: 'A 与 B 并列' },
  { type: 'composition', label: '组成关系', category: 'logical', description: 'A 由 B 组成' },
  { type: 'causality', label: '因果关系', category: 'logical', description: 'A 导致 B' },
  { type: 'derivation', label: '推导关系', category: 'logical', description: '由 A 推出 B' },
  { type: 'contrast', label: '对比关系', category: 'logical', description: 'A 与 B 形成对比' },
  { type: 'association', label: '关联关系', category: 'logical', description: 'A 与 B 相关' },
  // 补充关系
  { type: 'example', label: '举例说明', category: 'supplementary', description: '用 A 举例说明 B' },
  { type: 'explanation', label: '解释说明', category: 'supplementary', description: 'A 解释说明 B' },
  { type: 'evidence', label: '支持论据', category: 'supplementary', description: 'A 是支持 B 的论据' },
  { type: 'rebuttal', label: '反驳关系', category: 'supplementary', description: 'A 反驳 B' },
  { type: 'precondition', label: '前置条件', category: 'supplementary', description: 'A 是 B 的前置条件' },
  { type: 'sequence', label: '时间顺序', category: 'supplementary', description: 'A 先于 B 发生' },
  { type: 'citation', label: '引用关系', category: 'supplementary', description: 'A 引用了 B' },
  { type: 'custom', label: '自定义关系', category: 'supplementary', description: '自定义名称的关系' },
];

export const RELATION_MAP: Record<RelationType, RelationPreset> = RELATION_PRESETS.reduce(
  (acc, item) => {
    acc[item.type] = item;
    return acc;
  },
  {} as Record<RelationType, RelationPreset>,
);

export const RELATION_CATEGORY_LABEL: Record<RelationPreset['category'], string> = {
  logical: '逻辑关系',
  supplementary: '补充关系',
};

export const DEFAULT_EDGE_STYLE: EdgeStyle = {
  path: 'bezier',
  lineStyle: 'solid',
  arrow: 'end',
  color: '#64748B',
  width: 2,
  labelBg: '#FFFFFF',
  labelColor: '#334155',
};

export const DEFAULT_IMAGE_STYLE: ImageStyle = {
  borderRadius: 10,
  borderColor: '#E2E8F0',
  borderWidth: 0,
  shadow: true,
  opacity: 1,
  objectFit: 'cover',
  crop: { top: 0, right: 0, bottom: 0, left: 0 },
};

export const DEFAULT_CANVAS_SETTINGS: CanvasSettings = {
  background: 'dots',
  backgroundColor: '#F5F6FA',
  gridSize: 20,
  snapToGrid: false,
  showGuides: true,
  snapToNodes: true,
};

export const DEFAULT_GROUP_STYLE = {
  color: '#6366F1',
  background: 'rgba(99, 102, 241, 0.07)',
};

/** Swatches offered in color pickers. */
export const CARD_BACKGROUND_SWATCHES = [
  '#FFFFFF', '#F8FAFC', '#F1F5F9', '#FEF3C7', '#FEE2E2', '#DBEAFE',
  '#DCFCE7', '#F3E8FF', '#FCE7F3', '#E0F2FE', '#FFE4E6', '#1F2937',
  '#4F46E5', '#0F766E', '#B45309', '#BE123C',
];

export const TEXT_COLOR_SWATCHES = [
  '#1F2937', '#0F172A', '#334155', '#475569', '#64748B', '#94A3B8',
  '#FFFFFF', '#4F46E5', '#0F766E', '#B45309', '#BE123C', '#7C3AED',
];

export const LINE_COLOR_SWATCHES = [
  '#64748B', '#334155', '#0F172A', '#94A3B8', '#4F46E5', '#2563EB',
  '#0891B2', '#059669', '#D97706', '#DC2626', '#DB2777', '#7C3AED',
];

export const FONT_SIZE_OPTIONS = [12, 13, 14, 15, 16, 18, 20, 24, 28, 32, 40, 48];

export const CANVAS_BACKGROUNDS: { value: CanvasSettings['background']; label: string }[] = [
  { value: 'dots', label: '点阵' },
  { value: 'grid', label: '网格' },
  { value: 'solid', label: '纯色' },
];

export const CANVAS_COLOR_SWATCHES = [
  '#F5F6FA', '#FFFFFF', '#F8FAFC', '#F1F5F9', '#EEF2FF', '#F0FDF4',
  '#FFFBEB', '#FEF2F2', '#FAF5FF', '#ECFEFF', '#1E293B', '#0F172A',
];
