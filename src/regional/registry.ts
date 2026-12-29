// Enough for the story receipt and the save validator. Scene scripts, puzzle
// contents, answers and source lines travel in per-region data files.
export const regions = [
  [15, 'naha', '拍下窑口合照', 'wtf'],
  [21, 'kobe', '办港边小书展', 'twf'],
  [28, 'nara', '开纸偶教室', 'fbt'],
  [35, 'osaka', '举好接站牌', 'tbw'],
  [39, 'kurashiki', '送还旧书里的信', 'wft'],
  [42, 'aizome', '收好两块蓝布', 'tbf'],
  [49, 'hida', '分送朝市便当', 'wfb'],
  [56, 'kanazawa', '核对展览票根', 'bwt'],
  [60, 'gokayama', '给山村短片配音', 'tfb'],
  [70, 'yokohama', '排好双面影展', 'fbt'],
  [77, 'aomori', '画出夜祭小路', 'btw'],
  [81, 'otaru', '送风铃上船', 'wbt'],
  [85, 'gunma', '排好清雪班', 'ftb'],
  [91, 'theatre', '布置再演前厅', 'wtf'],
  [100, 'tokyo', '交出接力手帐', 'bft'],
] as const
export type End = (typeof regions)[number][0]
export const district = (day: number) => regions.find((r) => r[0] === day)
