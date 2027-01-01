<div align="center">
  <img src="docs/images/banner.png" alt="阿楷 · 衣橱 —— 一周七套素雅穿搭的学者桌宠" width="100%">

  <p>
    <a href="https://github.com/irreversible805/akai-study-buddy/releases/latest"><img src="https://img.shields.io/badge/%E6%8E%A8%E8%8D%90%E4%B8%8B%E8%BD%BD-%E9%98%BF%E6%A5%B7%C2%B7%E5%AD%A6%E4%B9%A0%E6%90%AD%E5%AD%90-b2442c.svg" alt="推荐下载 · 阿楷 · 学习搭子"></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-5c8a5c.svg" alt="MIT License"></a>
    <img src="https://img.shields.io/badge/platform-Windows%2010%2F11%20x64-4a7fb5.svg" alt="Windows 10/11 x64">
    <a href="https://www.electronjs.org/"><img src="https://img.shields.io/badge/Electron-45-47848F.svg?logo=electron&logoColor=white" alt="Electron 45"></a>
    <img src="https://img.shields.io/badge/tests-109%20passing-5c8a5c.svg" alt="109 tests passing">
    <a href="https://github.com/irreversible805/akai-wardrobe/releases/latest"><img src="https://img.shields.io/github/v/release/irreversible805/akai-wardrobe?color=b0894f" alt="Latest release"></a>
    <a href="https://github.com/irreversible805/akai-wardrobe/commits/main"><img src="https://img.shields.io/github/last-commit/irreversible805/akai-wardrobe" alt="Last commit"></a>
  </p>
</div>

> [!TIP]
> **想找完整版？** 主力项目是 **[阿楷 · 学习搭子（akai-study-buddy）](https://github.com/irreversible805/akai-study-buddy)**：31 段视频动画（专注书桌读书、捏睛明穴、十六样吃喝各有专属动画）、手机锁屏监督、139 位人物故事 —— [点此直接下载免安装版](https://github.com/irreversible805/akai-study-buddy/releases/latest)。
> 本仓库「衣橱」是同一位阿楷的**换装实验版**（七套穿搭 + 部分骨骼剪纸动画），视觉层还在完善中：想要完整体验请下载学习搭子，喜欢换装再来玩衣橱。

<p align="center">
  <img src="docs/images/bubbles/hello.png" alt="阿楷：衣裳换了，人还是这个人，书照旧读。">
</p>

阿楷陪你专注计时、监督摸鱼、按作息过日子、讲 139 位人物的励志故事、十六种投喂。视觉层是**同一角色的成套立绘变体 + 程序微动**：换装就是换图，所以能一周七天换七套素雅穿搭；另有两段**骨骼剪纸**小动作（伸懒腰、挑面）。全部离线运行，没有账号、遥测或外部服务器。

- 开源仓库：<https://github.com/irreversible805/akai-wardrobe>（MIT License）
- 主力完整版：[阿楷 · 学习搭子（akai-study-buddy）](https://github.com/irreversible805/akai-study-buddy) —— 31 段视频动画 + 手机专注监督 App；**想要完整体验请下载它**，本仓库是它的换装实验版
- 本工程是同一角色的换装实验版：台词、139 位人物故事、专注计时与寄语、分心监督与护盾、作息三餐、投喂、手机监督、踱步走远指路拟音、设置与战绩全部保留；视觉层从 31 段视频动画换成 **立绘变体 + 程序微动**，从而支持任意换装。视觉层仍在完善中：伸懒腰七套齐全，进食挑面目前只有试点一套，其余仍是静帧 + 进食微动。

<p align="center">
  <sub>
    <a href="#预览">预览</a>　·　<a href="#功能">功能</a>　·　<a href="#互动">互动</a>　·　<a href="#一周穿搭">一周穿搭</a>　·　<a href="#下载与运行">下载与运行</a>　·　<a href="#目录">目录</a>　·　<a href="#加一套新衣服">加一套新衣服</a>　·　<a href="#声明与许可">声明与许可</a>
  </sub>
</p>

<h2 align="center"><a name="预览"></a><img src="docs/images/titles/preview.png" alt="预览"></h2>

| 换装轮播 · 七套站姿 | 伸懒腰 · 骨骼剪纸 | 挑面循环 · 骨骼剪纸 |
| :---: | :---: | :---: |
| <img src="docs/images/outfits.gif" width="240" alt="七套穿搭轮播动图"> | <img src="docs/images/stretch.gif" width="270" alt="伸懒腰骨骼剪纸动图"> | <img src="docs/images/noodles.gif" width="330" alt="挑面骨骼剪纸动图"> |
| <sub>周一至周日交叉淡入，底部「周X · 穿搭名」与七点进度随之切换</sub> | <sub>七套各一套：躯干 + 左右整条袖子三片绕肩旋转，抬手 → 再顶 → 保持微颤 → 卸力</sub> | <sub>试点：红烧牛肉面 × 月白衬衫；手绕腕抬起，面条粘在筷上随臂拉伸摆动</sub> |

<p align="center">
  <img src="docs/images/bubbles/desk.png" alt="阿楷：书页翻过去，台灯的光正好落在这一行。">
</p>

| 专注中 · 坐姿书桌 | 待机 · 双击唤出操作栏 |
| :---: | :---: |
| <img src="docs/images/focus.png" width="300" alt="专注中（坐姿书桌）"> | <img src="docs/images/dock.png" width="300" alt="待机 + 双击唤出操作栏"> |

<p align="center">
  <img src="docs/images/desks.png" width="100%" alt="七套坐姿书桌场景横排对比">
</p>
<p align="center"><sub><b>坐姿书桌 · 七套一起换</b>　固定裁切对齐（暖罩台灯 + 兰花 + 书堆 + 马克杯），换装时桌面不跳动</sub></p>

<p align="center">
  <img src="docs/images/foods.png" width="800" alt="十六样吃喝场景（4×4）">
</p>
<p align="center"><sub><b>十六样吃喝</b>　吃东西时阿楷坐在书桌前，桌上摆着对应那份食物（每样 × 七套 = 112 张场景）</sub></p>

<p align="center">
  <img src="docs/images/wardrobe.png" width="820" alt="衣柜面板">
</p>
<p align="center"><sub><b>衣柜面板</b>　七套横排衣杆，标「穿着中 / 今日」，顶部开关控制按星期自动换装</sub></p>

| 投喂面板 | 专注战绩 |
| :---: | :---: |
| <img src="docs/images/feed.png" width="300" alt="投喂阿楷"> | <img src="docs/images/stats.png" width="300" alt="专注战绩"> |

<h2 align="center"><a name="功能"></a><img src="docs/images/titles/features.png" alt="功能"></h2>

- **专注计时**：设定任务与时长（温和 / 严格 / 强制锁屏），结束后自动进入休息，完成后有寄语。
- **分心监督与全屏护盾**：专注时切到娱乐窗口（B 站、抖音、Steam、游戏等）先轻声提醒，持续不离开会拉起全屏专注护盾并关掉娱乐窗口；网课、教程、论文等学习内容按白名单豁免。
- **手机专注监督（可选）**：设置里打开开关后出示绑定二维码，手机装「阿楷专注」（`phone-app/build/xiaoq-phone.apk`）扫码绑定。电脑开始专注后，手机解锁亮屏超过设定秒数（默认 4 秒，可调）自动息屏；绑定后手机端也会自动跟随电脑版更新。
- **作息与三餐**：按本地时间起床、洗漱、自己「点外卖」吃早饭 / 午饭 / 晚饭，饿了会放下手里的事去吃东西，夜里到点睡觉；作息规则可在设置里调整。
- **投喂阿楷**：底部操作栏打开「投喂阿楷」——温开水、热茶、温牛奶、热可可、鲜肉馄饨、皮蛋瘦肉粥、红烧牛肉面、番茄牛腩饭、小笼包、火腿三明治、日式饭团、肉夹馍、桂花糕、糖葫芦、核桃酥、蜜橘，十六样吃喝；吃的时候阿楷坐在书桌前，桌上摆着对应那份食物；吃得太饱会婉拒你。
- **人物故事**：非专注时给讲一位人物的励志故事，共 139 位（85 位中国科学家、32 位外国科学家、22 位中国历史名人），全部离线、分段气泡讲述，讲过的会记下来轮换。
- **桌面互动**：拖动换位置、鼠标指路「指个位置」、自动找空位踱步、背对走远、满屏文章时退到角落缩小不挡正文、右键菜单、托盘菜单、轻微环境拟音、按阅读速度收起的气泡。
- **专注战绩**：今日专注 / 完成轮数 / 拦回次数与近 7 天走势图。
- **阿楷的衣橱**：一周七套素雅穿搭，按星期自动换装（可关），也能手动换任意一套；换装会有专属台词。
- **骨骼剪纸动作**：伸懒腰（七套各一套）；挑面循环（试点：红烧牛肉面 × 月白衬衫）。

<h3 align="center"><a name="与视频动画版的差异"></a><img src="docs/images/titles/diff.png" alt="与视频动画版的差异"></h3>

[阿楷 · 学习搭子](https://github.com/irreversible805/akai-study-buddy) 里的专注读书 / 吃饭 / 睡觉 / 捏睛明穴等是独立视频片段；本版保留**坐姿书桌场景**，并用**骨骼剪纸**补上两个大动作：

- **专注读书与捏睛明穴**：换成「坐在书桌前读书」的坐姿立绘（七套各一张 `<id>-desk.png`，暖罩台灯 + 兰花 + 书堆 + 马克杯，固定裁切统一对齐，换装时书桌不跳动，底边锚定微缩放），并配气泡文字与拟音。
- **进食 / 饮水**：换成「坐在书桌前吃这份食物」的坐姿场景（`<id>-<食物clip>.png`，同一套书桌与裁切，配进食微动；十六样吃喝全部备齐，缺图时自动回退站姿）。
- **其余状态**（走路、休息、睡觉等）：**站姿立绘 + 微动（呼吸、轻晃、回弹）+ 气泡文字**，睡姿时呼吸放慢；床铺场景画面不再单独出现，功能与台词不变。
- **伸懒腰**：七套各一套的**骨骼剪纸动画**。关键帧来自各套举臂舒展图，切成躯干 + 左右整条袖子三片，运行时袖子绕肩点旋转（上扬回弹 → 再向上顶 → 保持微颤 → 卸力下落），躯干绕脚底纵向舒展，与站姿立绘交叉淡入对位。
- **进食挑面**（试点：红烧牛肉面 × 月白衬衫）：也是**骨骼剪纸循环**。在挑面的关键帧之外再备一张「右臂放下、手放桌面」的干净底图，把手 + 筷子、面条束从关键帧切出成两个图层，洞区用底图补平；播放时手绕腕抬起（挑起 → 再顶 → 抖着保持 → 回落回弹），面条锚点粘在筷子上随臂同转同移，再绕锚点纵向拉长 + 小幅摆动。其余穿搭与食物仍用静帧 + 进食微动（缺部件自动回退）。

<h2 align="center"><a name="互动"></a><img src="docs/images/titles/interact.png" alt="互动"></h2>

- **点一下**：阿楷说句话（点在手上是「指个位置」）
- **双击**：唤出底部操作栏——开始专注 / 投喂 / **衣橱** / 战绩 / 设置
- **按住拖动**：挪窗口（松手保存位置，自动夹在工作区内）
- **右键**：打开衣柜… / 换一套（七套单选） / 按星期自动换装 / 请阿楷讲一位人物 / 开始专注… / 给阿楷投喂… / 说句话 / 退出
- **托盘**：左键唤出阿楷；右键菜单含今日穿搭、打开衣柜、换一套、按星期自动换装等

衣柜是独立小窗（780×476）：七套横排衣杆，标「穿着中 / 今日」，顶部开关控制按星期自动换装。

<p align="center">
  <img src="docs/images/bubbles/tip.png" alt="小贴士：双击阿楷唤出操作栏，右键菜单也能随手换一套。">
</p>

<h2 align="center"><a name="一周穿搭"></a><img src="docs/images/titles/week.png" alt="一周穿搭"></h2>

<p align="center">
  <img src="docs/images/outfits.png" width="100%" alt="一周七套穿搭立绘（周一至周日）">
</p>
<p align="center"><sub>周一 米白风衣 · 周二 燕麦高领 · 周三 月白衬衫 · 周四 雾灰卫衣 · 周五 雾蓝风衣 · 周六 藏青开衫 · 周日 浅灰风衣</sub></p>

星期映射取 `getDay()`（周日 = 0），一周七套依次轮换：

| 星期 | id | 穿搭 | 类型 |
| --- | --- | --- | --- |
| 周一 | trench-cream | 米白风衣 · 驼色翻领 · 白高领 · 棕西裤 | 风衣（原版） |
| 周二 | turtleneck-oat | 燕麦色高领毛衣单穿 · 深棕灰西裤 | 高领毛衣 |
| 周三 | shirt-ivory | 象牙白牛津衬衫 · 炭灰西裤 · 细皮带 | 衬衫 |
| 周四 | sweatshirt-mist | 浅雾灰圆领卫衣 · 深蓝灰长裤 | 卫衣 |
| 周五 | trench-mistblue | 雾蓝长风衣 · 奶白高领 · 深灰蓝裤 | 风衣 |
| 周六 | cardigan-navy | 藏青针织开衫 · 白高领 · 中灰西裤 | 针织开衫 |
| 周日 | trench-dove | 浅灰长风衣 · 炭灰翻领 · 白高领 · 炭灰西裤 | 风衣 |

<h2 align="center"><a name="下载与运行"></a><img src="docs/images/titles/download.png" alt="下载与运行"></h2>

> [!TIP]
> 想要完整版？请前往主力项目 [阿楷 · 学习搭子](https://github.com/irreversible805/akai-study-buddy/releases/latest) 下载免安装版（31 段视频动画、手机专注监督）；下面这一份下载的是**衣橱换装版**。

<p align="center">
  <img src="docs/images/bubbles/download.png" alt="下载小贴士：解压就能用，不必安装 Node.js。">
</p>

<h3 align="center"><a name="直接下载推荐"></a><img src="docs/images/titles/sub-direct.png" alt="直接下载 · 衣橱版"></h3>

不用装 Node.js，也不用 `npm install`：

1. 打开 [Releases](https://github.com/irreversible805/akai-wardrobe/releases/latest)，下载 `akai-wardrobe-v0.1.0-win-x64.zip`。
2. 解压到任意位置（建议不要放在 `C:\Program Files` 等需要管理员权限的目录）。
3. 双击 `AkaiWardrobe.exe` 即可运行。程序未做代码签名，首次运行若弹出 Windows SmartScreen 提示，点「更多信息 → 仍要运行」。
4. 想用手机监督：手机装「阿楷专注」（`resources/xiaoq-phone.apk` 随程序附带），在设置里打开「手机专注监督」出示二维码，手机扫码绑定即可。

存档只存本机：`%APPDATA%\阿楷衣橱\buddy-state.json`（设置、作息、战绩、窗口位置，以及 `ui.wardrobe` 换装状态）。

<h3 align="center"><a name="从源码跑起来"></a><img src="docs/images/titles/sub-source.png" alt="从源码跑起来"></h3>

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
npm run readme-images                  # 由 shots/ 实拍、逐帧序列与 assets/raw/banner/ink-bg.png 生成 docs/images/（横幅 / 气泡 / 题签 / 动图 / 静态配图）
npx electron . --shot shots            # 截图模式：宠物窗各状态 + 七套坐姿 + 七套进食（eatBowl）+ 进食挑面定格与逐帧（eatseq-*）+ 伸懒腰定格与逐帧（rigseq-*）+ 各面板 + 护盾 + 衣柜
npx electron . --demo=<场景>           # 演示场景（idle/dock/desk/warn/sleep/bio/shield/setup…），userData 走临时目录
```

`--shot` / `--demo` 均使用临时 userData，不会动真实存档。

打包：

```bash
npm run package                        # @electron/packager 产出 release/akai-wardrobe-win32-x64（AkaiWardrobe.exe，内含 focus-helper 与手机 APK）
```

免安装 zip：`release/akai-wardrobe-v0.1.0-win-x64.zip`，解压后直接运行 `AkaiWardrobe.exe`，无需安装。

<h2 align="center"><a name="目录"></a><img src="docs/images/titles/tree.png" alt="目录"></h2>

```
src/main.js            主进程：宠物窗、衣柜面板窗、护盾窗、托盘、右键菜单、IPC、作息/专注/监督状态机
src/wardrobe.js        七套穿搭数据 + 星期映射 + weekly/fixed 状态纯逻辑
src/lines.js           台词池（含换装 wear / 跨天 day / 自动开关 autoOn·autoOff）
src/bios.js figures.js scientists.js  139 位人物故事数据
src/speech.js rotation.js activity.js rhythm.js logic.js placement.js monitor.js  纯逻辑模块
src/phone-bridge.js phone-version.js  手机配对与版本服务
src/store.js           存档读写（ui.wardrobe 随 ui 对象持久化）
src/preload.js         buddy / wardrobeApi / shieldApi / guideApi 桥接
src/native/focus-helper.cs(.exe)  前台窗口监测助手（分心监督用）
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
assets/raw/banner/ink-bg.png          ImageGen 水墨远山底图（README 横幅合成用，本地备料不入库；缺失时跳过横幅）
scripts/process-standees.js           站姿绿幕抠像 + 归一化
scripts/process-desks.js              坐姿书桌绿幕抠像（台灯暖光还原）+ 固定裁切对齐
scripts/process-eats.js               进食场景抠像（复用 process-desks 的抠像与裁切）
scripts/process-rig.js                伸懒腰抠像对齐 + 手臂多边形切部件 + 生成 rig-data.js
scripts/rig-outfits.json              七套伸懒腰的缩放/锚点/臂枢轴/切割多边形配置
scripts/process-eat-rig.js            进食挑面抠像对齐 + 手/面条多边形切部件 + 洞区底图补平 + 生成 eat-rig-data.js
scripts/eat-rig-outfits.json          「穿搭|食物」的挑面关键帧/底图路径、切割多边形、腕枢轴/锚点/幅度配置
scripts/contact-sheet.js              站姿、坐姿与进食场景对比图
scripts/build-readme-images.js        由 shots/ 实拍、逐帧序列与水墨底图生成 docs/images/ 的 README 配图（横幅 / 气泡 / 题签 / GIF / 静态图）
scripts/package.js                    打包（@electron/packager → release/）
docs/images/                          README 配图：横幅 banner.png 与社交预览图 social-preview.png、动图 outfits/stretch/noodles.gif、bubbles/ 气泡、titles/ 题签、其余静态实拍
build/icon.ico                        应用图标（由 icon.png 多尺寸合成）
phone-app/build/xiaoq-phone.apk       手机端「阿楷专注」（沿用老版安装包）
shots/                                截图与逐帧序列（不入库）
test/                                 单测（109 项）
LICENSE                               MIT
```

<h2 align="center"><a name="加一套新衣服"></a><img src="docs/images/titles/fashion.png" alt="加一套新衣服"></h2>

1. 站姿：以 `assets/raw/outfits/` 任意一张或原版 `idle.png` 为锚点，ImageGen 图生图「锁脸锁姿势只换衣、纯绿幕 #00FF00 背景」，存为 `assets/raw/outfits/<新id>.png`。
2. 坐姿：以该套站姿绿幕图和 `assets/raw/desks/` 任意一张书桌场景为参考（角色参考 + 构图参考），图生图「同角色穿这套衣服坐在书桌前读书、保持书桌台灯兰花布局、纯绿幕」，存为 `assets/raw/desks/<新id>.png`。
3. 在 `src/wardrobe.js` 的 `OUTFITS` 里登记（id / day / name / tag / pieces）。
4. 进食（可选）：以该套书桌绿幕场景为 Image 1、`assets/raw/eat-ref/<clip>.png` 为 Image 2，图生图「只把摊开的书换成某道菜、保持书桌台灯兰花布局、纯绿幕」，存为 `assets/raw/eats/<clip>/<新id>.png`。
5. `npm run standees`、`npm run desks`、`npm run eats` 重新抠像入库，`npm run sheet` 肉眼核对对齐，`npm test`，`npm start`。
6. 进食挑面剪纸（可选）：以该套 `assets/raw/eats/<clip>/<新id>.png` 为参考图生图一张同构图、同裁切的「右臂放下、手放桌面、碗里完整」底图，存为 `assets/raw/eat-rig/<clip>/<新id>-rest.png`；在 `scripts/eat-rig-outfits.json` 登记关键帧/底图路径并按 `npm run eat-rig` 出的 `shots/eat-rig/*-mask.png` 校准手与面条的多边形、腕枢轴和锚点，重跑 `npm run eat-rig`，`npm test` 后用 `--shot` 的 `eatrig-bowl-*` 定格帧核对。

<h2 align="center"><a name="声明与许可"></a><img src="docs/images/titles/license.png" alt="声明与许可"></h2>

- 本项目是个人学习作品，与 Qoder 官方无关，未获其赞助、认可或授权；角色、场景与动画素材由 AI 工具生成后经脚本处理，人物与情节纯属虚构。
- 台词与人物故事为原创整理（部分由 AI 辅助撰写），基于公开史料；史实或表述如有错漏，欢迎指正。
- 分心监督的严格模式会关闭你设定的娱乐进程窗口，请在了解其行为的前提下使用；本项目按「现状」提供，不附带任何明示或暗示的担保，作者不对使用造成的任何直接或间接损失负责。
- 第三方组件：Electron / Chromium（桌面运行时，打包时自动附带其许可文件）、qrcode-generator（内置于 `src/renderer/qrcode.js`，MIT © 2009 Kazuhiko Arase）、sharp / @electron/packager（素材处理与打包的开发依赖）。

<p align="center">
  <img src="docs/images/bubbles/bye.png" alt="阿楷：书读进去的时候，时间是安静的。">
</p>

[MIT](LICENSE) © 2026 irreversible805
