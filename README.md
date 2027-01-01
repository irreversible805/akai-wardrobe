# 阿楷 · 衣橱（akai-wardrobe）

住在 Windows 桌面上的学者桌宠阿楷：陪专注计时、监督摸鱼、按作息过日子、讲人物励志故事、十六种投喂——并且**一周七套素雅穿搭可按星期自动换，也能随手换**。

开源仓库：<https://github.com/irreversible805/akai-wardrobe>（MIT License）。

本工程是老「阿楷 · 学习搭子（akai-study-buddy）」的全功能移植版：台词、139 位人物故事、专注计时与寄语、分心监督与护盾、作息三餐、投喂、手机监督、踱步走远指路拟音、设置与战绩全部保留；视觉层从 31 段视频动画换成 **立绘变体 + 程序微动**，从而支持任意换装。

换装架构 = **同角色成套立绘变体 + 程序微动**：每套衣服是同一角色、同一姿势的立绘（图生图锁脸锁姿势、只换衣服），分**站姿**、**坐书桌读书**与**坐书桌进食**三套场景图；呼吸 / 轻晃 / 点击回弹 / 交叉淡入由程序统一驱动，换装就是换图，不重做动作。

## 功能

- **专注计时**：设定任务与时长（温和 / 严格 / 强制锁屏），结束后自动进入休息，完成后有寄语。
- **分心监督与全屏护盾**：专注时切到娱乐窗口（B 站、抖音、Steam、游戏等）先轻声提醒，持续不离开会拉起全屏专注护盾并关掉娱乐窗口；网课、教程、论文等学习内容按白名单豁免。
- **手机专注监督（可选）**：设置里打开开关后出示绑定二维码，手机装「阿楷专注」（`phone-app/build/xiaoq-phone.apk`）扫码绑定。电脑开始专注后，手机解锁亮屏超过设定秒数（默认 4 秒，可调）自动息屏。
- **作息与三餐**：按本地时间起床、洗漱、自己「点外卖」吃早饭 / 午饭 / 晚饭，饿了会放下手里的事去吃东西，夜里到点睡觉；作息规则可在设置里调整。
- **投喂阿楷**：底部操作栏打开「投喂阿楷」——温开水、热茶、温牛奶、热可可、鲜肉馄饨、皮蛋瘦肉粥、红烧牛肉面、番茄牛腩饭、小笼包、火腿三明治、日式饭团、肉夹馍、桂花糕、糖葫芦、核桃酥、蜜橘，十六样吃喝；吃的时候阿楷坐在书桌前，桌上摆着对应那份食物；吃得太饱会婉拒你。
- **人物故事**：非专注时给讲一位人物的励志故事，共 139 位（85 位中国科学家、32 位外国科学家、22 位中国历史名人），全部离线、分段气泡讲述，讲过的会记下来轮换。
- **桌面互动**：拖动换位置、鼠标指路「指个位置」、自动找空位踱步、背对走远、满屏文章时退到角落缩小不挡正文、右键菜单、托盘菜单、轻微环境拟音、按阅读速度收起的气泡。
- **专注战绩**：今日专注 / 完成轮数 / 拦回次数与近 7 天走势图。
- **阿楷的衣橱**：一周七套素雅穿搭，按星期自动换装（可关），也能手动换任意一套；换装会有专属台词。

### 与视频动画版的差异

老版专注读书 / 吃饭 / 睡觉 / 捏睛明穴等是独立视频片段；移植版保留**坐姿书桌场景**：专注读书与捏睛明穴时换成「坐在书桌前读书」的坐姿立绘（七套各一张 `<id>-desk.png`，暖罩台灯 + 兰花 + 书堆 + 马克杯，书桌固定裁切统一对齐，换装时书桌不跳动，底边锚定微缩放），并配气泡文字与拟音。进食 / 饮水时换成「坐在书桌前吃这份食物」的坐姿场景（`<id>-<食物clip>.png`，同一套书桌与裁切，配进食微动；十六样吃喝全部备齐，缺图时自动回退站姿）。其余状态（走路、休息、睡觉等）为**站姿立绘 + 微动（呼吸、轻晃、回弹）+ 气泡文字**，睡姿时呼吸放慢；床铺场景画面不再单独出现，功能与台词不变。**伸懒腰**是七套各一套的**骨骼剪纸动画**：关键帧来自各套举臂舒展图，切成躯干 + 左右整条袖子三片，运行时袖子绕肩点旋转（上扬回弹 → 再向上顶 → 保持微颤 → 卸力下落），躯干绕脚底纵向舒展，与站姿立绘交叉淡入对位。**进食挑面**（试点：红烧牛肉面 × 象牙白衬衫）也是**骨骼剪纸循环**：在挑面的关键帧之外再备一张「右臂放下、手放桌面」的干净底图，把手 + 筷子、面条束从关键帧切出成两个图层，洞区用底图补平；播放时手绕腕抬起（挑起 → 再顶 → 抖着保持 → 回落回弹），面条锚点粘在筷子上随臂同转同移，再绕锚点纵向拉长 + 小幅摆动，其余穿搭与食物仍用静帧 + 进食微动（缺部件自动回退）。

## 互动

- **点一下**：阿楷说句话（点在手上是「指个位置」）
- **双击**：唤出底部操作栏——开始专注 / 投喂 / **衣橱** / 战绩 / 设置
- **按住拖动**：挪窗口（松手保存位置，自动夹在工作区内）
- **右键**：打开衣柜… / 换一套（七套单选） / 按星期自动换装 / 请阿楷讲一位人物 / 开始专注… / 给阿楷投喂… / 说句话 / 退出
- **托盘**：左键唤出阿楷；右键菜单含今日穿搭、打开衣柜、换一套、按星期自动换装等

衣柜是独立小窗（780×476）：七套横排衣杆，标「穿着中 / 今日」，顶部开关控制按星期自动换装。

## 一周穿搭（getDay：周日 = 0）

| 星期 | id | 穿搭 | 类型 |
| --- | --- | --- | --- |
| 周一 | trench-cream | 米白风衣 · 驼色翻领 · 白高领 · 棕西裤 | 风衣（原版） |
| 周二 | turtleneck-oat | 燕麦色高领毛衣单穿 · 深棕灰西裤 | 高领毛衣 |
| 周三 | shirt-ivory | 象牙白牛津衬衫 · 炭灰西裤 · 细皮带 | 衬衫 |
| 周四 | sweatshirt-mist | 浅雾灰圆领卫衣 · 深蓝灰长裤 | 卫衣 |
| 周五 | trench-mistblue | 雾蓝长风衣 · 奶白高领 · 深灰蓝裤 | 风衣 |
| 周六 | cardigan-navy | 藏青针织开衫 · 白高领 · 中灰西裤 | 针织开衫 |
| 周日 | trench-dove | 浅灰长风衣 · 炭灰翻领 · 白高领 · 炭灰西裤 | 风衣 |

## 跑起来

```bash
npm install
npm start        # 启动桌宠（右下角）
npm test         # 全部纯逻辑单测（109 项）
```

素材与截图：

```bash
npm run standees                       # 站姿绿幕立绘 → 抠像 → 裁边 → 统一人物高 760 + 四周留边 12 入库
npm run desks                          # 坐姿书桌绿幕场景 → 抠像（含台灯暖光还原）→ 固定裁切对齐 → 560x560 画布入库
npm run eats                           # 进食场景绿幕图（assets/raw/eats/<clip>/<id>.png）→ 同套抠像裁切 → outfits/<id>-<clip>.png
npm run rig                            # 伸懒腰骨骼剪纸：七套关键帧抠像对齐 → 按 scripts/rig-outfits.json 切部件 → assets/outfits/rig/ + rig-data.js
npm run eat-rig                        # 进食骨骼剪纸（试点 eatBowl × shirt-ivory）：挑面关键帧 + 右臂放下底图（assets/raw/eat-rig/）→ 切 base/arm/noodles 三图层 → assets/outfits/eat-rig/ + eat-rig-data.js
npm run sheet                          # 七套站姿 + 七套坐姿书桌横排对比图，以及已有进食场景的 shots/eats-<clip>-sheet.png
npx electron . --shot shots            # 截图模式：宠物窗各状态 + 七套坐姿 + 七套进食（eatBowl）+ 进食挑面定格（时间线关键帧）+ 伸懒腰定格（时间线关键帧 + 七套各一张）+ 各面板 + 护盾 + 衣柜
npx electron . --demo=<场景>           # 演示场景（idle/dock/desk/warn/sleep/bio/shield/setup…），userData 走临时目录
```

`--shot` / `--demo` 均使用临时 userData，不会动真实存档。

打包：

```bash
npm run package                        # @electron/packager 产出 release/akai-wardrobe-win32-x64（AkaiWardrobe.exe，内含 focus-helper 与手机 APK）
```

免安装 zip：`release/akai-wardrobe-v0.1.0-win-x64.zip`，解压后直接运行 `AkaiWardrobe.exe`，无需安装。

## 目录

```
src/main.js            主进程：宠物窗、衣柜面板窗、护盾窗、托盘、右键菜单、IPC、作息/专注/监督状态机
src/wardrobe.js        七套穿搭数据 + 星期映射 + weekly/fixed 状态纯逻辑
src/lines.js           台词池（含换装 wear / 跨天 day / 自动开关 autoOn·autoOff）
src/bios.js figures.js scientists.js  139 位人物故事数据
src/speech.js rotation.js activity.js rhythm.js logic.js placement.js monitor.js  纯逻辑模块
src/phone-bridge.js phone-version.js  手机配对与版本服务
src/store.js           存档读写（ui.wardrobe 随 ui 对象持久化）
src/preload.js         buddy / wardrobeApi / shieldApi / guideApi 桥接
src/renderer/
  index.html app.css app.js           宠物窗：立绘按「穿搭 + 场景（站姿/坐姿书桌）」换图淡入 + data-mood 微动、气泡、操作栏、四个 sheet
  shield.html shield.css shield.js    全屏专注护盾（显示当前穿搭立绘）
  guide.html guide.css guide.js       「指个位置」引导层
  wardrobe.html wardrobe.css wardrobe.js  独立衣柜面板
  hotspots.js qrcode.js               热区与二维码
  rig.js rig-data.js                  伸懒腰骨骼剪纸时间线与各套部件/枢轴数据（rig-data.js 由 process-rig 生成）
  eat-rig.js eat-rig-data.js          进食挑面骨骼剪纸时间线（挑面循环）与各「穿搭|食物」部件/枢轴/锚点数据（eat-rig-data.js 由 process-eat-rig 生成）
  assets/outfits/<id>.png             七套归一化站姿透明立绘
  assets/outfits/<id>-desk.png        七套坐姿书桌场景（统一 560x560 画布、对齐）
  assets/outfits/<id>-<clip>.png      进食场景（同一裁切对齐；clip 为食物动画名，如 eatBowl）
  assets/outfits/rig/<id>/stretch-{base,arm-l,arm-r}.png  七套伸懒腰剪纸部件（520x883，卫衣 520x894）
  assets/outfits/eat-rig/<id>-<clip>/eat-{base,arm,noodles}.png  进食挑面剪纸部件（560x560，试点 shirt-ivory-eatBowl）
  assets/tray.png icon.png            托盘与应用图标
assets/raw/outfits/*.png              ImageGen 原始绿幕站姿立绘
assets/raw/desks/*.png                ImageGen 原始绿幕坐姿书桌场景（ref/ 为合成参考图）
assets/raw/eats/<clip>/<id>.png        ImageGen 原始绿幕进食场景（eat-ref/ 为老版姿势参考帧）
assets/raw/rig/<id>-stretch.png       ImageGen 原始绿幕伸懒腰关键帧（1024x1792）
assets/raw/eat-rig/<clip>/<id>-rest.png  ImageGen 进食「右臂放下」底图（与挑面关键帧同裁切对齐；试点 eatBowl × shirt-ivory，本地备料不入库）
scripts/process-standees.js           站姿绿幕抠像 + 归一化
scripts/process-desks.js              坐姿书桌绿幕抠像（台灯暖光还原）+ 固定裁切对齐
scripts/process-eats.js               进食场景抠像（复用 process-desks 的抠像与裁切）
scripts/process-rig.js                伸懒腰抠像对齐 + 手臂多边形切部件 + 生成 rig-data.js
scripts/rig-outfits.json              七套伸懒腰的缩放/锚点/臂枢轴/切割多边形配置
scripts/process-eat-rig.js            进食挑面抠像对齐 + 手/面条多边形切部件 + 洞区底图补平 + 生成 eat-rig-data.js
scripts/eat-rig-outfits.json          「穿搭|食物」的挑面关键帧/底图路径、切割多边形、腕枢轴/锚点/幅度配置
scripts/contact-sheet.js              站姿、坐姿与进食场景对比图
scripts/package.js                    打包（@electron/packager → release/）
build/icon.ico                        应用图标（由 icon.png 多尺寸合成）
phone-app/build/xiaoq-phone.apk       手机端「阿楷专注」（沿用老版安装包）
shots/                                截图
test/                                 单测（109 项）
LICENSE                               MIT
```

存档：`%APPDATA%\阿楷衣橱\buddy-state.json`（设置、作息、战绩、窗口位置，以及 `ui.wardrobe` 换装状态）。

## 加一套新衣服

1. 站姿：以 `assets/raw/outfits/` 任意一张或原版 `idle.png` 为锚点，ImageGen 图生图「锁脸锁姿势只换衣、纯绿幕 #00FF00 背景」，存为 `assets/raw/outfits/<新id>.png`。
2. 坐姿：以该套站姿绿幕图和 `assets/raw/desks/` 任意一张书桌场景为参考（角色参考 + 构图参考），图生图「同角色穿这套衣服坐在书桌前读书、保持书桌台灯兰花布局、纯绿幕」，存为 `assets/raw/desks/<新id>.png`。
3. 在 `src/wardrobe.js` 的 `OUTFITS` 里登记（id / day / name / tag / pieces）。
4. 进食（可选）：以该套书桌绿幕场景为 Image 1、`assets/raw/eat-ref/<clip>.png` 为 Image 2，图生图「只把摊开的书换成某道菜、保持书桌台灯兰花布局、纯绿幕」，存为 `assets/raw/eats/<clip>/<新id>.png`。
5. `npm run standees`、`npm run desks`、`npm run eats` 重新抠像入库，`npm run sheet` 肉眼核对对齐，`npm test`，`npm start`。
6. 进食挑面剪纸（可选）：以该套 `assets/raw/eats/<clip>/<新id>.png` 为参考图生图一张同构图、同裁切的「右臂放下、手放桌面、碗里完整」底图，存为 `assets/raw/eat-rig/<clip>/<新id>-rest.png`；在 `scripts/eat-rig-outfits.json` 登记关键帧/底图路径并按 `npm run eat-rig` 出的 `shots/eat-rig/*-mask.png` 校准手与面条的多边形、腕枢轴和锚点，重跑 `npm run eat-rig`，`npm test` 后用 `--shot` 的 `eatrig-bowl-*` 定格帧核对。
