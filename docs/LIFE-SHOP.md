# 生活手账的商店

## 2026-12-22 水饺跟随生活菜谱

生活任务的 recipeId 传到家具互动。`house-dumpling` 不会启动电饭煲，角色取餐时移动碗显示蒸饺模型，完成后上报带任务编号的 `meal_eat`，中途取消不记作已吃。桥接按该事件形成「吃了水饺」时间线素材，不增加米饭计数。其余餐食和手动电饭煲沿用原逻辑。验证：`node test/cabin-life-browser.mjs`、`node test/furniture-play-browser.mjs`、`node --test test/furniture-play.test.mjs`。

2026-12-19 桌面兼容修复。本机小屋使用 Edge 100，遇到只用 dvh 的高度规则时会按内容收缩，在 1684×898 的窗口中只显示一行四件。手账和预览先用 vh 给出高度，再让支持 dvh 的浏览器覆盖。购买提示改用普通样式类。手账的「刷新」只读数据，更新网页后请在小屋窗口按 Ctrl+R。

用本机 Edge 复测时，在 web 目录设置 CABIN_BUILD_DIR 指向新构建的目录，BROWSER_PATH 指向 msedge.exe，运行 `node test/life-shop-desktop.mjs`。两个场景都要显示 24 种食材，且能打开预览并翻看 35 种零食。该测试在隔离的浏览器中使用临时库存。兼容修复前的文件保存在 `D:/Dafeiyu/_backups/shop-height-20261219`。

2026-12-19 更新。打开小屋的「生活 → 商店」，采购食材、购买零食、背包与礼物分别记录本次打开手账时的页码。翻页和切换栏目保留没买的食材数量。底部可以直接选页。点商品图打开模型，拖动旋转、滚轮或双指缩放，按 Esc 回到货架。

商品改成左图右文，图框沿用零食小店的尺寸，桌面 72 像素，窄屏 56 像素。点购物车价格按钮购买，食材旁的数字是本次采购量。购买成功提示短暂显示在手账标题处，避免压缩货架后改变页码。

商店按照可用宽高安排一到四列，能放下全部商品时自动收起翻页栏。1280×860 和 1366×768 实测可一次显示 24 种食材，390×844 手机每页可看 12 种食材。只观察整个货架的尺寸，避免切换翻页栏时反复触发布局。每页只生成当前商品卡。

32-pantry-art 与同前缀的四个素材文件为 24 种食材及三件收藏礼物提供共享几何体。购买零食和两种点心礼物使用现有零食模型。87-cabin-life-ui.js 与 87-cabin-life.css 管理手账的布局。69-shop-viewer.js 继续使用小屋原有的模型浏览器。

在 web 目录运行 `node test/life-shop-browser.mjs` 检查多种视口、模型、页码、购物和清空末页。指定 CABIN_BUILD_DIR 后运行 `node build.mjs home cabin` 和 `node test/cabin-life-browser.mjs`，检查两个场景中打开和关闭两类预览。测试用临时数据，不下真实订单。

本机部署只更新 haibian/web 下的 home.html 与 cabin.html。紧凑布局之前的源码与页面在 `D:/Dafeiyu/_backups/shop-compact-20261219`。最初增加模型之前的备份在 `D:/Dafeiyu/_backups/shop-20261219-0215`。回退时对照所需版本的 web 目录恢复两个页面并刷新即可。
