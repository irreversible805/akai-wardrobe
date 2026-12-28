'use strict';

// 外国伟大科学家与中国历史名人的励志小传名录。
// 这些人物不走百度百科检索，用的是随程序附带的 src/data/figure-bios.json 里手写的小传；
// curated: true 让 findBio 直接取附带文本。group 只用于区分「外国科学家」与「历史名人」。

const FOREIGN_SCIENTISTS = [
  { id: 'archimedes', name: '阿基米德', field: '古希腊数学家、物理学家' },
  { id: 'nicolaus-copernicus', name: '哥白尼', field: '波兰天文学家' },
  { id: 'galileo-galilei', name: '伽利略', field: '意大利天文学家、物理学家' },
  { id: 'johannes-kepler', name: '开普勒', field: '德国天文学家' },
  { id: 'isaac-newton', name: '牛顿', field: '英国物理学家、数学家' },
  { id: 'carl-friedrich-gauss', name: '高斯', field: '德国数学家' },
  { id: 'leonhard-euler', name: '欧拉', field: '瑞士数学家' },
  { id: 'michael-faraday', name: '法拉第', field: '英国物理学家、化学家' },
  { id: 'james-clerk-maxwell', name: '麦克斯韦', field: '英国物理学家' },
  { id: 'charles-darwin', name: '达尔文', field: '英国生物学家' },
  { id: 'louis-pasteur', name: '巴斯德', field: '法国微生物学家、化学家' },
  { id: 'gregor-mendel', name: '孟德尔', field: '奥地利遗传学家' },
  { id: 'dmitri-mendeleev', name: '门捷列夫', field: '俄国化学家' },
  { id: 'alfred-nobel', name: '诺贝尔', field: '瑞典化学家、发明家' },
  { id: 'alexander-graham-bell', name: '贝尔', field: '苏格兰裔发明家' },
  { id: 'thomas-edison', name: '爱迪生', field: '美国发明家' },
  { id: 'nikola-tesla', name: '特斯拉', field: '塞尔维亚裔美国发明家' },
  { id: 'marie-curie', name: '居里夫人', field: '波兰裔法国物理学家、化学家' },
  { id: 'max-planck', name: '普朗克', field: '德国物理学家' },
  { id: 'ernest-rutherford', name: '卢瑟福', field: '新西兰裔英国物理学家' },
  { id: 'albert-einstein', name: '爱因斯坦', field: '德裔美国物理学家' },
  { id: 'niels-bohr', name: '玻尔', field: '丹麦物理学家' },
  { id: 'edwin-hubble', name: '哈勃', field: '美国天文学家' },
  { id: 'ada-lovelace', name: '阿达·洛夫莱斯', field: '英国数学家' },
  { id: 'srinivasa-ramanujan', name: '拉马努金', field: '印度数学家' },
  { id: 'emmy-noether', name: '埃米·诺特', field: '德国数学家' },
  { id: 'alan-turing', name: '图灵', field: '英国数学家、计算机先驱' },
  { id: 'john-von-neumann', name: '冯·诺依曼', field: '匈牙利裔美国数学家、计算机先驱' },
  { id: 'richard-feynman', name: '费曼', field: '美国物理学家' },
  { id: 'grace-hopper', name: '格蕾丝·霍珀', field: '美国计算机科学家' },
  { id: 'barbara-mcclintock', name: '麦克林托克', field: '美国遗传学家' },
  { id: 'stephen-hawking', name: '霍金', field: '英国物理学家' },
].map((item) => ({ ...item, group: 'foreign', curated: true }));

const HISTORY_FIGURES = [
  { id: 'kongzi', name: '孔子', field: '思想家、教育家' },
  { id: 'simaqian', name: '司马迁', field: '史学家、文学家' },
  { id: 'zhangqian', name: '张骞', field: '探险家、外交家' },
  { id: 'suwu', name: '苏武', field: '汉朝使臣' },
  { id: 'zhangheng', name: '张衡', field: '天文学家、发明家' },
  { id: 'zuchongzhi', name: '祖冲之', field: '数学家、天文学家' },
  { id: 'lidaoyuan', name: '郦道元', field: '地理学家' },
  { id: 'wangxizhi', name: '王羲之', field: '书法家' },
  { id: 'xuanzang', name: '玄奘', field: '佛学家、旅行家' },
  { id: 'dufu', name: '杜甫', field: '诗人' },
  { id: 'fanzhongyan', name: '范仲淹', field: '政治家、文学家' },
  { id: 'shenkuo', name: '沈括', field: '科学家、政治家' },
  { id: 'sushi', name: '苏轼', field: '文学家' },
  { id: 'lishizhen', name: '李时珍', field: '医药学家' },
  { id: 'xuxiake', name: '徐霞客', field: '地理学家、旅行家' },
  { id: 'songyingxing', name: '宋应星', field: '科学家' },
  { id: 'wangyangming', name: '王阳明', field: '思想家、军事家' },
  { id: 'zhenghe', name: '郑和', field: '航海家' },
  { id: 'guyanwu', name: '顾炎武', field: '思想家、学者' },
  { id: 'pusongling', name: '蒲松龄', field: '文学家' },
  { id: 'qibaishi', name: '齐白石', field: '画家' },
  { id: 'luxun', name: '鲁迅', field: '文学家、思想家' },
].map((item) => ({ ...item, group: 'history', curated: true }));

const FIGURES = [...FOREIGN_SCIENTISTS, ...HISTORY_FIGURES];

module.exports = { FOREIGN_SCIENTISTS, HISTORY_FIGURES, FIGURES };
