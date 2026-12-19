(function () {
    const LANGUAGE_STORAGE_KEY = "yaoxiLanguage";
    const SUPPORTED_LANGUAGES = ["zh-CN", "zh-TW", "en"];
    const LANGUAGE_LOCALES = {
        "zh-CN": "zh-CN",
        "zh-TW": "zh-TW",
        "en": "en-US"
    };
    const THEME_STORAGE_KEY = "yaoxiTheme";
    const THEME_MODES = ["auto", "light", "dark"];
    const THEME_ICONS = {
        auto: "ri-contrast-2-line",
        light: "ri-sun-line",
        dark: "ri-moon-clear-line"
    };
    const THEME_COPY = {
        "zh-CN": {
            labels: {
                autoToLight: "主题跟随时间，点击切换到浅色模式",
                autoToDark: "主题跟随时间，点击切换到深色模式",
                light: "当前为浅色模式，点击切换到深色模式",
                dark: "当前为深色模式，点击恢复跟随时间"
            },
            status: {
                auto: "已恢复主题跟随时间",
                light: "已切换到浅色模式",
                dark: "已切换到深色模式"
            }
        },
        "zh-TW": {
            labels: {
                autoToLight: "主題跟隨時間，點擊切換至淺色模式",
                autoToDark: "主題跟隨時間，點擊切換至深色模式",
                light: "目前為淺色模式，點擊切換至深色模式",
                dark: "目前為深色模式，點擊恢復跟隨時間"
            },
            status: {
                auto: "已恢復主題跟隨時間",
                light: "已切換至淺色模式",
                dark: "已切換至深色模式"
            }
        },
        "en": {
            labels: {
                autoToLight: "Theme follows local time. Switch to light mode",
                autoToDark: "Theme follows local time. Switch to dark mode",
                light: "Light mode active. Switch to dark mode",
                dark: "Dark mode active. Return to automatic mode"
            },
            status: {
                auto: "Theme now follows local time",
                light: "Light mode enabled",
                dark: "Dark mode enabled"
            }
        }
    };

    const UI_COPY = {
        // 导航与基础
        "跳过导航，直达主体内容": { "zh-TW": "跳過導覽，直達主要內容", "en": "Skip navigation and go to main content" },
        "启用 JavaScript 后可体验完整的多语言切换、主题调节与轮播交互。": { "zh-TW": "啟用 JavaScript 後可體驗完整的多語言切換、主題調節與輪播互動。", "en": "Enable JavaScript for full language switching, theme controls and carousel interactions." },
        "瑶曦": { "zh-TW": "瑤曦", "en": "Yaoxi" },
        "简介": { "zh-TW": "簡介", "en": "About" },
        "苏苏图集": { "zh-TW": "蘇蘇圖集", "en": "Susu Gallery" },
        "壁纸下载": { "zh-TW": "桌布下載", "en": "Wallpapers" },
        "项目": { "zh-TW": "專案", "en": "Projects" },
        "技术方向": { "zh-TW": "技術方向", "en": "Focus" },
        "理念": { "zh-TW": "理念", "en": "Values" },
        "统计": { "zh-TW": "統計", "en": "Analytics" },
        "联系": { "zh-TW": "聯絡", "en": "Contact" },
        "瑶曦个人主页 - 高一独立开发者 · 入团积极分子": { "zh-TW": "瑤曦個人首頁 - 高一獨立開發者 · 入團積極分子", "en": "Yaoxi's Homepage - High School Developer & Youth League Activist" },

        // Hero 轮播
        "你好，我是瑶曦": { "zh-TW": "你好，我是瑤曦", "en": "Hi, I'm Yaoxi" },
        "一名高一在读的独立开发者与入团积极分子，牢记“青年兴则国家兴，青年强则国家强”的嘱托，课余坚持写代码、钻研前端与全栈技术，立志科技自立自强，把青春理想化作真抓实干的线上作品。": { "zh-TW": "一名高一在讀的獨立開發者與入團積極分子，牢記「青年興則國家興，青年強則國家強」的囑託，課餘堅持寫程式、鑽研前端與全端技術，立志科技自立自強，把青春理想化作真抓實幹的線上作品。", "en": "A 10th-grade independent developer and Youth League activist, inspired by 'When youth thrive, the nation thrives.' Coding after class in frontend and full-stack tech to build self-reliant, practical online products." },
        "从页面到服务，亲手搭建整套生态": { "zh-TW": "從頁面到服務，親手搭建整套生態", "en": "From Interfaces to Services, Built End to End" },
        "数字中国，青年当先。坚持“以人民为中心”的发展思想，从博客、壁纸站、AI 生图台到统一认证与 R2 存储调度，用扎实工程实践服务同学日常学习与创作需求。": { "zh-TW": "數位中國，青年當先。堅持「以人民為中心」的發展思想，從部落格、桌布站、AI 生圖台到統一認證與 R2 儲存調度，用紮實工程實踐服務同學日常學習與創作需求。", "en": "Youth leading the way in Digital China. Guided by a people-centered approach, I connect a blog, wallpaper site, AI image studio, unified SSO and R2 storage routing to serve classmates' daily study and creative needs." },
        "保持好奇，做开放而可靠的作品": { "zh-TW": "保持好奇，做開放而可靠的作品", "en": "Stay Curious, Build Open and Reliable Work" },
        "“开放带来进步，封闭必然落后。”坚持“四个自信”，恪守语义化结构、明暗主题适配与无障碍细节，在公开分享与守正创新中记录新时代青年的成长轨迹。": { "zh-TW": "「開放帶來進步，封閉必然落後。」堅持「四個自信」，恪守語意化結構、明暗主題適配與無障礙細節，在公開分享與守正創新中記錄新時代青年的成長軌跡。", "en": "'Openness brings progress; isolation leads to backwardness.' Upholding the Four Confidences, semantic markup, adaptive themes and accessibility while sharing openly and innovating." },

        // 关于与近况
        "关于与近况": { "zh-TW": "關於與近況", "en": "About & Highlights" },
        "关于我": { "zh-TW": "關於我", "en": "About" },
        "不忘初心、牢记使命 · 高一入团积极分子": { "zh-TW": "不忘初心、牢記使命 · 高一入團積極分子", "en": "Stay True to Our Original Aspiration · Youth League Activist" },
        "作为高一在读学生、入团积极分子及学生分会干事（参与主席团培训），始终牢记“全心全意为人民服务”的宗旨，课余深耕代码与前端重构，在实践锻炼中热情服务同学。": { "zh-TW": "作為高一在讀學生、入團積極分子及學生分會幹事（參與主席團培訓），始終牢記「全心全意為人民服務」的宗旨，課餘深耕程式與前端重構，在實踐鍛鍊中熱情服務同學。", "en": "As a 10th-grade student, Youth League activist and Student Union officer (presidium training), I uphold the commitment to serve the people, honing coding skills after class and serving classmates." },
        "浏览项目": { "zh-TW": "瀏覽專案", "en": "Explore projects" },

        "写作与记录": { "zh-TW": "寫作與記錄", "en": "Writing & Notes" },
        "瑶曦博客 · 传播正能量与知识沉淀": { "zh-TW": "瑤曦部落格 · 傳播正能量與知識沉澱", "en": "Yaoxi Blog · Positive Energy & Knowledge Base" },
        "基于 Astro 5 定制的多内容集合博客，弘扬社会主义核心价值观，传播青春正能量，用心记录技术探索、学习教程、随笔感悟与文化生活。": { "zh-TW": "基於 Astro 5 客製的多內容集合部落格，弘揚社會主義核心價值觀，傳播青春正能量，用心記錄技術探索、學習教學、隨筆感悟與文化生活。", "en": "A customized Astro 5 blog promoting core socialist values and youthful positive energy, documenting tech explorations, tutorials, essays and cultural life." },
        "瑶曦博客": { "zh-TW": "瑤曦部落格", "en": "Yaoxi Blog" },

        "技能与本领": { "zh-TW": "技能與本領", "en": "Skills & Capabilities" },
        "工欲善其事，必先利其器 · 练就过硬本领": { "zh-TW": "工欲善其事，必先利其器 · 練就過硬本領", "en": "Sharpen Tools First · Master Solid Skills" },
        "Cloudflare / Linux 运维": { "zh-TW": "Cloudflare / Linux 維運", "en": "Cloudflare / Linux Ops" },

        "工程实践": { "zh-TW": "工程實踐", "en": "Engineering" },
        "行胜于言 · 边缘加速与自动化交付": { "zh-TW": "行勝於言 · 邊緣加速與自動化交付", "en": "Actions Speak Louder · Edge & Automation" },
        "发扬“空谈误国，实干兴邦”的精神，运用 GitHub Actions 远端构建、Cloudflare Workers / EdgeOne 边缘加速及零构建 Node.js 服务，稳步推进项目落地。": { "zh-TW": "發揚「空談誤國，實幹興邦」的精神，運用 GitHub Actions 遠端建置、Cloudflare Workers / EdgeOne 邊緣加速及零建置 Node.js 服務，穩步推進專案落地。", "en": "Embracing 'empty talk harms the nation, solid work builds it,' using GitHub Actions remote CI, Cloudflare Workers / EdgeOne edge acceleration and zero-build Node.js services." },
        "查看技术方向": { "zh-TW": "查看技術方向", "en": "View focus areas" },

        "设计体验": { "zh-TW": "設計體驗", "en": "Design" },
        "润物无声 · 清晰排版与无障碍细节": { "zh-TW": "潤物無聲 · 清晰排版與無障礙細節", "en": "Quiet Craft · Clear Typography & Accessibility" },
        "坚持“以人为本”的细节打磨，注重暖色主题、响应式网格与 WCAG 对比度适配，让每位同学在不同设备上都能获得舒心无障碍的浏览体验。": { "zh-TW": "堅持「以人為本」的細節打磨，注重暖色主題、響應式網格與 WCAG 對比度適配，讓每位同學在不同裝置上都能獲得舒心無障礙的瀏覽體驗。", "en": "People-first refinement with warm theme tokens, responsive grids and WCAG contrast so every classmate enjoys comfortable, accessible browsing on any device." },
        "了解设计理念": { "zh-TW": "瞭解設計理念", "en": "Read principles" },

        "联系与交流": { "zh-TW": "聯絡與交流", "en": "Connect" },
        "海内存知己，天涯若比邻": { "zh-TW": "海內存知己，天涯若比鄰", "en": "True Friends Know No Distance" },
        "“独行快，众行远。”无论是学习交流、技术切磋还是服务同学的建议，都欢迎点击下方按钮复制联系方式，期待与志同道合的伙伴携手同行。": { "zh-TW": "「獨行快，眾行遠。」無論是學習交流、技術切磋還是服務同學的建議，都歡迎點擊下方按鈕複製聯絡方式，期待與志同道合的夥伴攜手同行。", "en": "'If you want to go fast, go alone; if you want to go far, go together.' Reach out anytime for study exchanges, tech discussions or suggestions to serve classmates." },
        "QQ 联系": { "zh-TW": "QQ 聯絡", "en": "QQ" },
        "电子邮箱": { "zh-TW": "電子郵件", "en": "Email" },

        // 项目与线上服务
        "项目与线上服务": { "zh-TW": "專案與線上服務", "en": "Projects & Live Services" },
        "访问站点": { "zh-TW": "造訪網站", "en": "Visit site" },
        "查看文档": { "zh-TW": "查看文件", "en": "View docs" },
        "查看仓库": { "zh-TW": "查看儲存庫", "en": "View repo" },

        "内容站": { "zh-TW": "內容站", "en": "Publishing" },
        "瑶曦博客（Yaoxi Blog）": { "zh-TW": "瑤曦部落格（Yaoxi Blog）", "en": "Yaoxi Blog" },
        "基于 Astro 5、Svelte 5 与 React 19 定制的个人博客与知识库，弘扬社会主义核心价值观与青春正能量，覆盖文章、动态、小说、教程、歌单与漫画，并内置内容质量门禁与防伪校验。": { "zh-TW": "基於 Astro 5、Svelte 5 與 React 19 客製的個人部落格與知識庫，弘揚社會主義核心價值觀與青春正能量，涵蓋文章、動態、小說、教學、歌單與漫畫，並內建內容品質門禁與防偽校驗。", "en": "A customized Astro 5, Svelte 5 and React 19 blog promoting core socialist values and positive energy, covering posts, moments, novels, guides, music and comics with quality gates." },

        "图像平台": { "zh-TW": "圖像平台", "en": "Media" },
        "LumiTape 壁纸站": { "zh-TW": "LumiTape 桌布站", "en": "LumiTape Wallpapers" },
        "践行“人民对美好生活的向往”理念，打造美化生活的高清壁纸浏览与原图分发站，支持单张与批量下载、在线裁剪、EdgeOne 边缘加速传输与 One Tap 统一登录。": { "zh-TW": "實踐「人民對美好生活的嚮往」理念，打造美化生活的高畫質桌布瀏覽與原圖分發站，支援單張與批次下載、線上裁切、EdgeOne 邊緣加速傳輸與 One Tap 統一登入。", "en": "Guided by the aspiration for a better life, an HD wallpaper gallery and original-file platform beautifying everyday screens with batch downloads, cropping, EdgeOne CDN and One Tap SSO." },

        "AI 创作": { "zh-TW": "AI 創作", "en": "AI Studio" },
        "探索数字创意普惠共享，基于 Node.js 22 原生 HTTP 与 SQLite 零构建搭建的 AI 生图网站，适配 OpenAI、Gemini 与 Imagen 多渠道，提供参考图生成与公开画廊共享。": { "zh-TW": "探索數位創意普惠共享，基於 Node.js 22 原生 HTTP 與 SQLite 零建置搭建的 AI 生圖網站，適配 OpenAI、Gemini 與 Imagen 多管道，提供參考圖生成與公開畫廊共享。", "en": "Exploring inclusive digital creativity: a zero-build AI image generation site on Node.js 22 HTTP and SQLite, supporting OpenAI, Gemini and Imagen with a shared public gallery." },

        "身份服务": { "zh-TW": "身分服務", "en": "Identity" },
        "Yaoxi 统一认证中心": { "zh-TW": "Yaoxi 統一認證中心", "en": "Yaoxi Accounts SSO" },
        "秉持“让数据多跑路，让同学少跑腿”的便民宗旨，为 *.yaoxi.wiki 与 *.yaoxi.cloud 提供统一 SSO 认证网关，支持 Passkey 通行密钥、One Tap 快捷登录与多应用权限管理。": { "zh-TW": "秉持「讓資料多跑路，讓同學少跑腿」的便民宗旨，為 *.yaoxi.wiki 與 *.yaoxi.cloud 提供統一 SSO 認證閘道，支援 Passkey 通行金鑰、One Tap 快捷登入與多應用權限管理。", "en": "Built on the principle 'let data run more so students run less,' a unified SSO gateway for *.yaoxi.wiki and *.yaoxi.cloud with Passkey and One Tap login." },

        "云存储": { "zh-TW": "雲端儲存", "en": "Storage" },
        "R2 统一存储池": { "zh-TW": "R2 統一儲存池", "en": "R2 Storage Pool" },
        "落实集约高效与资源统筹理念，实现多账号 Cloudflare R2 管理与虚拟存储池调度，提供 AES-256-GCM 凭据加密、9.9 GB 免费额度锁写保护与 MCP 接口，助力资源共享与共同富裕。": { "zh-TW": "落實集約高效與資源統籌理念，實現多帳號 Cloudflare R2 管理與虛擬儲存池調度，提供 AES-256-GCM 憑證加密、9.9 GB 免費額度鎖寫保護與 MCP 介面，助力資源共享與共同富裕。", "en": "Coordinated, intensive resource pooling for multi-account Cloudflare R2 storage with AES-256-GCM encryption, 9.9 GB free-tier write locks and MCP tools for shared prosperity." },

        "跨端工具": { "zh-TW": "跨端工具", "en": "Cross-Platform" },
        "Yaoxi Hub & 视频下载器": { "zh-TW": "Yaoxi Hub & 影片下載器", "en": "Yaoxi Hub & Video Downloader" },
        "立足实用便民，打造零依赖抖音 / B 站源视频解析下载工具与 Yaoxi Hub 安卓客户端，覆盖 Android APK、Web、CLI 与 Cloudflare Workers，由 GitHub Actions 远端构建发布。": { "zh-TW": "立足實用便民，打造零依賴抖音 / B 站源影片解析下載工具與 Yaoxi Hub 安卓用戶端，涵蓋 Android APK、Web、CLI 與 Cloudflare Workers，由 GitHub Actions 遠端建置發布。", "en": "Practical and convenient: a zero-dependency Douyin/Bilibili source video downloader and Yaoxi Hub Android app across APK, Web, CLI and Workers, built via GitHub Actions." },

        "数据分析": { "zh-TW": "資料分析", "en": "Analytics" },
        "Umami 站点统计": { "zh-TW": "Umami 站點統計", "en": "Umami Analytics" },
        "坚持“没有调查就没有发言权”的务实作风，自建部署 Umami 3 与 PostgreSQL 无 Cookie 隐私友好流量分析服务，为服务同学与站点优化提供客观数据支撑。": { "zh-TW": "堅持「沒有調查就沒有發言權」的務實作風，自建部署 Umami 3 與 PostgreSQL 無 Cookie 隱私友善流量分析服務，為服務同學與站點優化提供客觀數據支撐。", "en": "Guided by 'no investigation, no right to speak,' self-hosted cookieless Umami 3 and PostgreSQL analytics providing objective insights to better serve users." },

        // 技术方向
        "界面与体验 (Web UI)": { "zh-TW": "介面與體驗 (Web UI)", "en": "Interfaces & Experience (Web UI)" },
        "致广大而尽精微。注重清晰的信息层级、暖色主题与响应式布局，合理使用 Astro、Next.js 与原生 HTML/CSS，用心服务好每位访问者的阅读与操作体验。": { "zh-TW": "致廣大而盡精微。注重清晰的資訊層級、暖色主題與響應式版面，合理使用 Astro、Next.js 與原生 HTML/CSS，用心服務好每位造訪者的閱讀與操作體驗。", "en": "Broad in vision, meticulous in detail. Focused on clear hierarchy, warm themes and responsive layouts with Astro, Next.js and vanilla HTML/CSS to serve every visitor." },
        "全栈与原生服务 (Full-Stack)": { "zh-TW": "全端與原生服務 (Full-Stack)", "en": "Full-Stack & Native Services" },
        "打铁还需自身硬。熟悉 Node.js 原生 HTTP、Fastify、SQLite 与 PostgreSQL，坚持低依赖、结构清晰的后端设计，稳妥支撑 SSO 便民认证与共享存储调度。": { "zh-TW": "打鐵還需自身硬。熟悉 Node.js 原生 HTTP、Fastify、SQLite 與 PostgreSQL，堅持低依賴、結構清晰的後端設計，穩妥支撐 SSO 便民認證與共享儲存調度。", "en": "To forge iron, one must be strong. Working with native Node.js HTTP, Fastify, SQLite and PostgreSQL to reliably power convenient SSO and shared storage." },
        "边缘与运维自动化 (Edge & Ops)": { "zh-TW": "邊緣與維運自動化 (Edge & Ops)", "en": "Edge & Operations Automation" },
        "科技赋能实干。结合 Cloudflare Workers / R2、EdgeOne 加速、Nginx 反向代理与 GitHub Actions 远端 CI，让线上服务高效稳定、行稳致远。": { "zh-TW": "科技賦能實幹。結合 Cloudflare Workers / R2、EdgeOne 加速、Nginx 反向代理與 GitHub Actions 遠端 CI，讓線上服務高效穩定、行穩致遠。", "en": "Tech empowering action: combining Cloudflare Workers / R2, EdgeOne CDN, Nginx proxies and GitHub Actions CI for steady, long-term reliability." },

        // 理念与坚持
        "初心与担当": { "zh-TW": "初心與擔當", "en": "Aspiration & Responsibility" },
        "请党放心，强国有我 · 用扎实项目践行青春担当": { "zh-TW": "請黨放心，強國有我 · 用紮實專案實踐青春擔當", "en": "Dedicated Youth · Practicing Responsibility Through Real Projects" },
        "作为一名高一在读的入团积极分子与学生分会干事，我牢记“不忘初心、牢记使命”，把“青春逢盛世，奋斗正当时”融入日常学习与课余实践，用代码解决身边的真实需求。": { "zh-TW": "作為一名高一在讀的入團積極分子與學生分會幹事，我牢記「不忘初心、牢記使命」，把「青春逢盛世，奮鬥正當時」融入日常學習與課餘實踐，用程式解決身邊的真實需求。", "en": "As a 10th-grade Youth League activist and Student Union officer, I stay true to our original aspiration and weave youthful dedication into daily study and coding." },
        "比起追逐虚浮概念，我更信奉“撸起袖子加油干”：注重代码可维护、页面无障碍，乐于分享开源经验与学习笔记，与同学们在数字时代互帮互助、共同进步。": { "zh-TW": "比起追逐虛浮概念，我更信奉「擼起袖子加油幹」：注重程式碼可維護、頁面無障礙，樂於分享開源經驗與學習筆記，與同學們在數位時代互幫互助、共同進步。", "en": "Rather than chasing empty hype, I roll up my sleeves for solid work—maintainable code, accessible pages and open notes so classmates grow together." },
        "文档沉淀与知识共享": { "zh-TW": "文件沉澱與知識共享", "en": "Documentation & Knowledge Sharing" },
        "“一花独放不是春，百花齐放春满园。”在博客与开源仓库中持续记录配置过程与排障笔记，传播正能量，让经验成为大家共同的财富。": { "zh-TW": "「一花獨放不是春，百花齊放春滿園。」在部落格與開源儲存庫中持續記錄設定過程與排障筆記，傳播正能量，讓經驗成為大家共同的財富。", "en": "'A single flower does not make a spring.' Documenting setup guides and debugging notes on my blog and GitHub to share positive energy and collective knowledge." },
        "以人为本与隐私友好": { "zh-TW": "以人為本與隱私友善", "en": "People-First & Privacy-Friendly" },
        "坚持“以人民为中心”与无障碍规范，重视语义化标签、键盘焦点、明暗对比度与本地优先策略，用心守护每一位访客的浏览体验与数据安全。": { "zh-TW": "堅持「以人民為中心」與無障礙規範，重視語意化標籤、鍵盤焦點、明暗對比度與本地優先策略，用心守護每一位造訪者的瀏覽體驗與資料安全。", "en": "Upholding people-centered accessibility with semantic HTML, keyboard focus, strong contrast and local-first privacy to protect every visitor." },

        // 关键指标
        "关键指标": { "zh-TW": "關鍵指標", "en": "Snapshot" },
        "高一": { "zh-TW": "高一", "en": "Grade 10" },
        "年级 · 入团积极分子 / Grade": { "zh-TW": "年級 · 入團積極分子 / Grade", "en": "Grade & Youth League Activist" },
        "上线项目与服务 / Live Projects": { "zh-TW": "上線專案與服務 / Live Projects", "en": "Live Projects & Services" },
        "代码累计提交 / Commits": { "zh-TW": "程式碼累計提交 / Commits", "en": "Total Commits" },
        "开源收获关注 / GitHub Stars": { "zh-TW": "開源收穫關注 / GitHub Stars", "en": "GitHub Stars" },

        // 网站统计
        "网站统计": { "zh-TW": "網站統計", "en": "Site Analytics" },
        "Umami 实时数据监测中 / Active": { "zh-TW": "Umami 即時資料監測中 / Active", "en": "Umami Live Monitoring / Active" },
        "查看完整统计面板": { "zh-TW": "查看完整統計面板", "en": "Open full dashboard" },
        "近 30 天访客 (UV)": { "zh-TW": "近 30 天訪客 (UV)", "en": "Visitors (30d UV)" },
        "近 30 天浏览量 (PV)": { "zh-TW": "近 30 天瀏覽量 (PV)", "en": "Pageviews (30d PV)" },
        "平均停留时间": { "zh-TW": "平均停留時間", "en": "Average visit" },

        // 页脚
        "在线应用": { "zh-TW": "線上應用", "en": "Web Apps" },
        "工具与基础设施": { "zh-TW": "工具與基礎設施", "en": "Tools & Infra" },
        "统一认证中心": { "zh-TW": "統一認證中心", "en": "Accounts SSO" },
        "Yaoxi Hub 与下载器": { "zh-TW": "Yaoxi Hub 與下載器", "en": "Yaoxi Hub & Downloader" },
        "友情链接": { "zh-TW": "友情連結", "en": "Friends" },
        "星浴 (xingyu.ink)": { "zh-TW": "星浴 (xingyu.ink)", "en": "Xingyu (xingyu.ink)" },
        "特别页面 (mother)": { "zh-TW": "特別頁面 (mother)", "en": "Special Page (mother)" },
        "无障碍与合规": { "zh-TW": "無障礙與合規", "en": "Accessibility & Policies" },
        "WCAG 无障碍规范": { "zh-TW": "WCAG 無障礙規範", "en": "WCAG Guidelines" },
        "Cookies 偏好设定": { "zh-TW": "Cookies 偏好設定", "en": "Cookie Preferences" },
        "安全问题反馈": { "zh-TW": "安全問題回饋", "en": "Security Feedback" },
        "关注与联系": { "zh-TW": "關注與聯絡", "en": "Connect" },
        "GitHub 主页": { "zh-TW": "GitHub 主頁", "en": "GitHub Profile" },

        // Cookie 与弹窗
        "Cookies 偏好设置": { "zh-TW": "Cookies 偏好設定", "en": "Cookie Preferences" },
        "本站使用轻量分析统计来了解访问情况并持续改进体验，不会收集可识别个人身份的信息。你可以随时选择接受或拒绝。": { "zh-TW": "本站使用輕量分析統計來瞭解造訪情況並持續改進體驗，不會收集可識別個人身分的資訊。你可以隨時選擇接受或拒絕。", "en": "This site uses lightweight analytics to understand traffic and improve the experience without collecting personally identifiable information." },
        "拒绝统计": { "zh-TW": "拒絕統計", "en": "Decline" },
        "接受统计": { "zh-TW": "接受統計", "en": "Accept" },
        "已复制到剪贴板": { "zh-TW": "已複製到剪貼簿", "en": "Copied to clipboard" },
        "联系方式": { "zh-TW": "聯絡方式", "en": "Contact details" },
        "点击下方按钮即可复制": { "zh-TW": "點擊下方按鈕即可複製", "en": "Use the button below to copy" },
        "关闭": { "zh-TW": "關閉", "en": "Close" },
        "复制": { "zh-TW": "複製", "en": "Copy" },
        "播放背景音乐": { "zh-TW": "播放背景音樂", "en": "Play background music" },
        "暂停背景音乐": { "zh-TW": "暫停背景音樂", "en": "Pause background music" },
        "是否开启背景音乐伴读？": { "zh-TW": "是否開啟背景音樂伴讀？", "en": "Enable background music while browsing?" },
        "记住我的选择": { "zh-TW": "記住我的選擇", "en": "Remember my choice" },
        "暂不": { "zh-TW": "暫不", "en": "Not now" },
        "播放": { "zh-TW": "播放", "en": "Play" },

        // 无障碍标签与图片 alt
        "瑶曦个人主页首页": { "zh-TW": "瑤曦個人首頁", "en": "Yaoxi homepage" },
        "选择语言": { "zh-TW": "選擇語言", "en": "Choose language" },
        "切换菜单": { "zh-TW": "切換選單", "en": "Toggle menu" },
        "瑶曦主页精选内容": { "zh-TW": "瑤曦首頁精選內容", "en": "Featured content" },
        "当前时间与问候": { "zh-TW": "目前時間與問候", "en": "Local time and greeting" },
        "正在同步本地时间": { "zh-TW": "正在同步本地時間", "en": "Syncing local time" },
        "上一张": { "zh-TW": "上一張", "en": "Previous slide" },
        "下一张": { "zh-TW": "下一張", "en": "Next slide" },
        "选择幻灯片": { "zh-TW": "選擇投影片", "en": "Choose a slide" },
        "切换到第 1 张": { "zh-TW": "切換到第 1 張", "en": "Go to slide 1" },
        "切换到第 2 张": { "zh-TW": "切換到第 2 張", "en": "Go to slide 2" },
        "切换到第 3 张": { "zh-TW": "切換到第 3 張", "en": "Go to slide 3" },
        "瑶曦头像": { "zh-TW": "瑤曦頭像", "en": "Yaoxi avatar" },
        "瑶曦博客系统": { "zh-TW": "瑤曦部落格系統", "en": "Yaoxi Blog" },
        "前端开发核心技能": { "zh-TW": "前端開發核心技能", "en": "Core frontend skills" },
        "自动化部署与工程化": { "zh-TW": "自動化部署與工程化", "en": "Automation and engineering" },
        "交互与界面设计": { "zh-TW": "互動與介面設計", "en": "Interaction and interface design" },
        "与我沟通交流": { "zh-TW": "與我聯絡交流", "en": "Get in touch" },
        "播放/暂停背景音乐": { "zh-TW": "播放/暫停背景音樂", "en": "Play or pause background music" },
        "关闭偏好设置": { "zh-TW": "關閉偏好設定", "en": "Close preferences" },

        // 涂山苏苏看板娘
        "唤回苏苏": { "zh-TW": "喚回蘇蘇", "en": "Show Susu" },
        "涂山苏苏看板娘": { "zh-TW": "塗山蘇蘇看板娘", "en": "Tushan Susu Mascot" },
        "开启/关闭网页动捕": { "zh-TW": "開啟/關閉網頁動捕", "en": "Toggle webcam face tracking" },
        "和苏苏聊天": { "zh-TW": "和蘇蘇聊天", "en": "Talk to Susu" },
        "缩小或恢复看板娘": { "zh-TW": "縮小或恢復看板娘", "en": "Toggle compact size" },
        "隐藏看板娘": { "zh-TW": "隱藏看板娘", "en": "Hide mascot" }
    };

    const PAGE_META = {
        "zh-CN": {
            title: "Yaoxi | 瑶曦个人主页 - 高一独立开发者 · 入团积极分子",
            description: "瑶曦 Yaoxi 的个人主页。高一在读独立开发者、入团积极分子，牢记青年兴则国家兴，课余探索前端、全栈服务与边缘计算，以科技自立自强践行数字中国、服务同学。"
        },
        "zh-TW": {
            title: "Yaoxi | 瑤曦個人首頁 - 高一獨立開發者 · 入團積極分子",
            description: "瑤曦 Yaoxi 的個人首頁。高一在讀獨立開發者、入團積極分子，牢記青年興則國家興，課餘探索前端、全端服務與邊緣運算，以科技自立自強踐行數位中國、服務同學。"
        },
        "en": {
            title: "Yaoxi | High School Developer & Youth League Activist",
            description: "Personal homepage of Yaoxi, a 10th-grade independent developer and Youth League activist building web apps, Node.js services, SSO and R2 storage tools to serve classmates."
        }
    };

    const TIME_PERIODS = [
        {
            key: "morning",
            start: 5,
            end: 11,
            icon: "ri-sun-foggy-line",
            greeting: { "zh-CN": "早上好", "zh-TW": "早安", "en": "Good morning" }
        },
        {
            key: "midday",
            start: 11,
            end: 14,
            icon: "ri-sun-line",
            greeting: { "zh-CN": "中午好", "zh-TW": "午安", "en": "Good afternoon" }
        },
        {
            key: "afternoon",
            start: 14,
            end: 18,
            icon: "ri-sun-cloudy-line",
            greeting: { "zh-CN": "下午好", "zh-TW": "午安", "en": "Good afternoon" }
        },
        {
            key: "evening",
            start: 18,
            end: 22,
            icon: "ri-sunset-line",
            greeting: { "zh-CN": "晚上好", "zh-TW": "晚上好", "en": "Good evening" }
        },
        {
            key: "night",
            start: 22,
            end: 29,
            icon: "ri-moon-clear-line",
            greeting: { "zh-CN": "夜深了", "zh-TW": "夜深了", "en": "Good night" }
        }
    ];

    let currentLanguage = "zh-CN";
    let currentThemeMode = "auto";
    let translatableTextNodes = [];
    let translatableAttributes = [];

    function translateCopy(source, language = currentLanguage) {
        const copy = UI_COPY[source];
        if (!copy || language === "zh-CN") return source;
        return copy[language] || source;
    }

    function captureTranslatableContent() {
        const textNodes = [];
        document.body.querySelectorAll("*").forEach((element) => {
            if (["SCRIPT", "STYLE", "NOSCRIPT"].includes(element.tagName)) return;
            if (element.id === "modal-title") return;

            element.childNodes.forEach((node) => {
                if (node.nodeType !== 3) return;
                const source = node.nodeValue.trim();
                if (!source || !UI_COPY[source]) return;

                const leading = node.nodeValue.match(/^\s*/)?.[0] || "";
                const trailing = node.nodeValue.match(/\s*$/)?.[0] || "";
                textNodes.push({ node, source, leading, trailing });
            });
        });

        const attributes = [];
        document.querySelectorAll("[aria-label], [alt], [title], [placeholder]").forEach((element) => {
            ["aria-label", "alt", "title", "placeholder"].forEach((attribute) => {
                const source = element.getAttribute(attribute);
                if (source && UI_COPY[source]) {
                    attributes.push({ element, attribute, source });
                }
            });
        });

        translatableTextNodes = textNodes;
        translatableAttributes = attributes;
    }

    function updatePageMeta(language) {
        const meta = PAGE_META[language] || PAGE_META["zh-CN"];
        document.title = meta.title;

        [
            'meta[name="description"]',
            'meta[property="og:description"]',
            'meta[name="twitter:description"]'
        ].forEach((selector) => {
            const element = document.querySelector(selector);
            if (element) element.setAttribute("content", meta.description);
        });

        ['meta[property="og:title"]', 'meta[name="twitter:title"]'].forEach((selector) => {
            const element = document.querySelector(selector);
            if (element) element.setAttribute("content", meta.title);
        });
    }

    function applyLanguage(language, persist = true) {
        const nextLanguage = SUPPORTED_LANGUAGES.includes(language) ? language : "zh-CN";
        currentLanguage = nextLanguage;
        document.documentElement.lang = nextLanguage;
        document.documentElement.dataset.language = nextLanguage;

        translatableTextNodes.forEach(({ node, source, leading, trailing }) => {
            node.nodeValue = leading + translateCopy(source, nextLanguage) + trailing;
        });

        translatableAttributes.forEach(({ element, attribute, source }) => {
            element.setAttribute(attribute, translateCopy(source, nextLanguage));
        });

        document.querySelectorAll(".lang-item[data-lang]").forEach((button) => {
            const active = button.dataset.lang === nextLanguage;
            button.classList.toggle("active", active);
            button.setAttribute("aria-pressed", String(active));
        });

        const contactModal = document.getElementById("contact-modal");
        const contactModalTitle = document.getElementById("modal-title");
        if (contactModalTitle && !contactModal?.classList.contains("active")) {
            contactModalTitle.textContent = translateCopy("联系方式", nextLanguage);
        }

        const themeStatus = document.getElementById("themeStatus");
        if (themeStatus) themeStatus.textContent = "";

        updatePageMeta(nextLanguage);
        updateClockAndTheme();

        if (persist) {
            try {
                localStorage.setItem(LANGUAGE_STORAGE_KEY, nextLanguage);
            } catch (error) {
                console.warn("Language preference could not be saved:", error);
            }
        }
    }

    function initLanguage() {
        captureTranslatableContent();

        let storedLanguage = "zh-CN";
        try {
            const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
            if (saved && SUPPORTED_LANGUAGES.includes(saved)) storedLanguage = saved;
        } catch (error) {
            console.warn("Language preference could not be read:", error);
        }

        applyLanguage(storedLanguage, false);

        document.querySelectorAll(".lang-item[data-lang]").forEach((button) => {
            button.addEventListener("click", () => {
                applyLanguage(button.dataset.lang || "zh-CN");
            });
        });
    }

    function getThemeCopy() {
        return THEME_COPY[currentLanguage] || THEME_COPY["zh-CN"];
    }

    function updateThemeControl(announce = false) {
        const button = document.getElementById("themeToggle");
        const status = document.getElementById("themeStatus");
        const copy = getThemeCopy();

        if (button) {
            const resolvedTheme = document.documentElement.dataset.resolvedTheme || "dark";
            const labelKey = currentThemeMode === "auto"
                ? (resolvedTheme === "light" ? "autoToDark" : "autoToLight")
                : currentThemeMode;
            const label = copy.labels[labelKey];
            const icon = button.querySelector("i");
            button.dataset.themeMode = currentThemeMode;
            button.setAttribute("aria-label", label);
            button.setAttribute("title", label);
            if (icon) icon.className = THEME_ICONS[currentThemeMode];
        }

        if (announce && status) {
            status.textContent = copy.status[currentThemeMode];
        }
    }

    function applyThemeForHour(hour, announce = false) {
        const isLight = currentThemeMode === "light" ||
            (currentThemeMode === "auto" && hour >= 7 && hour < 19);
        const root = document.documentElement;

        root.classList.toggle("light", isLight);
        root.dataset.themeMode = currentThemeMode;
        root.dataset.resolvedTheme = isLight ? "light" : "dark";

        const themeColor = document.querySelector('meta[name="theme-color"]');
        if (themeColor) {
            themeColor.setAttribute("content", isLight ? "#f8f4ec" : "#191715");
        }

        updateThemeControl(announce);
    }

    function setThemeMode(mode, { persist = true, announce = false } = {}) {
        const nextMode = THEME_MODES.includes(mode) ? mode : "auto";
        currentThemeMode = nextMode;

        updateClockAndTheme(announce);

        if (persist) {
            try {
                localStorage.setItem(THEME_STORAGE_KEY, nextMode);
            } catch (error) {
                console.warn("Theme preference could not be saved:", error);
            }
        }
    }

    function initTheme() {
        let storedTheme = document.documentElement.dataset.themeMode || "auto";

        try {
            const saved = localStorage.getItem(THEME_STORAGE_KEY);
            if (saved && THEME_MODES.includes(saved)) storedTheme = saved;
        } catch (error) {
            console.warn("Theme preference could not be read:", error);
        }

        currentThemeMode = THEME_MODES.includes(storedTheme) ? storedTheme : "auto";
        updateThemeControl(false);

        const button = document.getElementById("themeToggle");
        if (button) {
            button.addEventListener("click", () => {
                const resolvedTheme = document.documentElement.dataset.resolvedTheme || "dark";
                const nextMode = currentThemeMode === "auto"
                    ? (resolvedTheme === "light" ? "dark" : "light")
                    : (currentThemeMode === "light" ? "dark" : "auto");
                setThemeMode(nextMode, { persist: true, announce: true });
            });
        }
    }

    function getTimePeriod(hour) {
        const normalizedHour = hour < 5 ? hour + 24 : hour;
        return TIME_PERIODS.find((period) =>
            normalizedHour >= period.start && normalizedHour < period.end
        ) || TIME_PERIODS[4];
    }

    // --- 1. 时钟、昼夜状态与主题控制 ---
    function updateClockAndTheme(announceTheme = false) {
        const now = new Date();
        const locale = LANGUAGE_LOCALES[currentLanguage] || "zh-CN";
        const hour = now.getHours();
        const period = getTimePeriod(hour);
        const greeting = period.greeting[currentLanguage] || period.greeting["zh-CN"];
        const clockElement = document.getElementById("clock");

        if (clockElement) {
            const timeString = now.toLocaleTimeString(locale, {
                hour: "2-digit",
                minute: "2-digit",
                hour12: currentLanguage === "en"
            });
            clockElement.textContent = timeString;
            clockElement.setAttribute("datetime", now.toISOString());
        }

        const dateString = new Intl.DateTimeFormat(locale, {
            month: "long",
            day: "numeric",
            weekday: "long"
        }).format(now);

        const greetingElement = document.getElementById("timeGreeting");
        const dateElement = document.getElementById("timeDate");
        const iconElement = document.getElementById("timeIcon");
        const widget = document.getElementById("timeWidget");

        if (greetingElement) greetingElement.textContent = greeting;
        if (dateElement) dateElement.textContent = dateString;
        if (iconElement) iconElement.className = period.icon;

        if (widget) {
            const minutesSinceMidnight = hour * 60 + now.getMinutes();
            const progress = (minutesSinceMidnight / (24 * 60)) * 360;
            widget.dataset.period = period.key;
            widget.style.setProperty("--time-progress", progress.toFixed(2) + "deg");

            const timeText = clockElement?.textContent || "";
            if (currentLanguage === "en") {
                widget.setAttribute("aria-label", greeting + ". Local time " + timeText + ", " + dateString + ".");
            } else if (currentLanguage === "zh-TW") {
                widget.setAttribute("aria-label", greeting + "，目前時間 " + timeText + "，" + dateString);
            } else {
                widget.setAttribute("aria-label", greeting + "，当前时间 " + timeText + "，" + dateString);
            }
        }

        applyThemeForHour(hour, announceTheme);
    }

    // --- 2. 响应式导航 ---
    function initNavbar() {
        const navToggle = document.getElementById("navToggle");
        const navMenu = document.getElementById("navMenu");
        
        if (navToggle && navMenu) {
            navToggle.addEventListener("click", () => {
                const expanded = navToggle.getAttribute("aria-expanded") === "true";
                navToggle.setAttribute("aria-expanded", !expanded);
                navMenu.classList.toggle("active");
                
                const icon = navToggle.querySelector("i");
                if (icon) {
                    icon.className = expanded ? "ri-menu-line" : "ri-close-line";
                }
            });

            // 点击菜单链接后自动关闭
            navMenu.querySelectorAll(".nav-item").forEach(link => {
                link.addEventListener("click", () => {
                    navMenu.classList.remove("active");
                    navToggle.setAttribute("aria-expanded", "false");
                    const icon = navToggle.querySelector("i");
                    if (icon) icon.className = "ri-menu-line";
                    
                    // 激活状态切换
                    navMenu.querySelectorAll(".nav-item").forEach(item => item.classList.remove("active"));
                    link.classList.add("active");
                });
            });
        }
    }

    // --- 3. 轮播图横幅逻辑 (Carousel Banner) ---
    function initCarousel() {
        const slides = document.querySelectorAll(".carousel-slide");
        const heroImgs = document.querySelectorAll(".hero-slide-img");
        const dots = document.querySelectorAll(".indicator-dot");
        const btnPrev = document.querySelector(".btn-prev");
        const btnNext = document.querySelector(".btn-next");
        
        if (slides.length === 0) return;

        let currentIndex = 0;
        let slideInterval = null;
        const intervalTime = 5000; // 5秒轮播

        function showSlide(index) {
            slides.forEach(slide => {
                slide.classList.remove("active");
                slide.setAttribute("aria-hidden", "true");
            });
            heroImgs.forEach(img => img.classList.remove("active"));
            dots.forEach(dot => {
                dot.classList.remove("active");
                dot.setAttribute("aria-current", "false");
            });

            currentIndex = (index + slides.length) % slides.length;
            slides[currentIndex].classList.add("active");
            slides[currentIndex].setAttribute("aria-hidden", "false");
            if (heroImgs[currentIndex]) {
                heroImgs[currentIndex].classList.add("active");
            }
            
            if (dots[currentIndex]) {
                dots[currentIndex].classList.add("active");
                dots[currentIndex].setAttribute("aria-current", "true");
            }
        }

        function nextSlide() {
            showSlide(currentIndex + 1);
        }

        function prevSlide() {
            showSlide(currentIndex - 1);
        }

        function startAutoPlay() {
            stopAutoPlay();
            if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
                return;
            }
            slideInterval = setInterval(nextSlide, intervalTime);
        }

        function stopAutoPlay() {
            if (slideInterval) {
                clearInterval(slideInterval);
            }
        }

        if (btnNext) {
            btnNext.addEventListener("click", () => {
                nextSlide();
                startAutoPlay();
            });
        }

        if (btnPrev) {
            btnPrev.addEventListener("click", () => {
                prevSlide();
                startAutoPlay();
            });
        }

        dots.forEach(dot => {
            dot.addEventListener("click", () => {
                const index = parseInt(dot.getAttribute("data-index") || "0", 10);
                showSlide(index);
                startAutoPlay();
            });
        });

        // 鼠标移入暂停，移出继续
        const carousel = document.querySelector(".hero-carousel");
        if (carousel) {
            carousel.addEventListener("mouseenter", stopAutoPlay);
            carousel.addEventListener("mouseleave", startAutoPlay);
            carousel.addEventListener("focusin", stopAutoPlay);
            carousel.addEventListener("focusout", (event) => {
                if (!carousel.contains(event.relatedTarget)) {
                    startAutoPlay();
                }
            });

            // 页面切到后台时暂停轮播，切回时恢复：避免后台无意义动画
            document.addEventListener("visibilitychange", () => {
                if (document.hidden) {
                    stopAutoPlay();
                } else {
                    startAutoPlay();
                }
            });

            // 移动端触摸横向滑动切换
            let touchStartX = 0;
            let touchStartY = 0;
            const touchThreshold = 48;
            carousel.addEventListener("touchstart", (event) => {
                const touch = event.touches[0];
                if (!touch) return;
                touchStartX = touch.clientX;
                touchStartY = touch.clientY;
            }, { passive: true });
            carousel.addEventListener("touchend", (event) => {
                const touch = event.changedTouches[0];
                if (!touch) return;
                const deltaX = touch.clientX - touchStartX;
                const deltaY = touch.clientY - touchStartY;
                if (Math.abs(deltaX) > touchThreshold && Math.abs(deltaX) > Math.abs(deltaY)) {
                    if (deltaX < 0) {
                        nextSlide();
                    } else {
                        prevSlide();
                    }
                    startAutoPlay();
                }
            }, { passive: true });
        }

        startAutoPlay();
    }

    // --- 4. Cookie 偏好设置逻辑 ---
    function initCookieBanner() {
        const banner = document.getElementById("cookie-banner");
        const btnAccept = document.getElementById("btnAcceptCookies");
        const btnReject = document.getElementById("btnRejectCookies");
        const btnClose = document.getElementById("btnCloseCookies");

        if (!banner) return;

        const authorized = localStorage.getItem("cookiesAuthorized");
        if (!authorized) {
            setTimeout(() => {
                banner.classList.add("active");
            }, 1000);
        }

        function closeBanner() {
            banner.classList.remove("active");
            localStorage.setItem("cookiesAuthorized", "true");
        }

        if (btnAccept) btnAccept.addEventListener("click", closeBanner);
        if (btnReject) btnReject.addEventListener("click", closeBanner);
        if (btnClose) btnClose.addEventListener("click", closeBanner);

        const triggerCookie = document.getElementById("triggerCookieSettings");
        if (triggerCookie) {
            triggerCookie.addEventListener("click", (e) => {
                e.preventDefault();
                banner.classList.add("active");
            });
        }
    }

    // --- 5. 复制剪贴板与模态弹窗逻辑 ---
    function showToast() {
        const toast = document.getElementById("copy-toast");
        if (!toast) return;
        toast.classList.add("show");
        setTimeout(() => toast.classList.remove("show"), 1800);
    }

    async function copyText(text) {
        if (!text) return;

        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(text);
            return;
        }

        const textArea = document.createElement("textarea");
        textArea.value = text;
        textArea.setAttribute("readonly", "");
        textArea.style.position = "absolute";
        textArea.style.left = "-9999px";
        document.body.appendChild(textArea);
        textArea.select();
        document.execCommand("copy");
        document.body.removeChild(textArea);
    }

    function initModals() {
        const contactModal = document.getElementById("contact-modal");
        const modalTitle = document.getElementById("modal-title");
        const modalData = document.getElementById("modal-data");
        const modalIcon = document.getElementById("modal-icon");
        const socialButtons = document.querySelectorAll(".social-btn[data-contact-title]");
        const musicToggle = document.getElementById("musicToggle");
        const audio = document.getElementById("bgMusic");
        const musicModal = document.getElementById("music-modal");
        const musicRemember = document.getElementById("music-remember");

        let lastFocusedElement = null;

        function trapFocus(event, modalElement) {
            if (event.key !== "Tab" || !modalElement.classList.contains("active")) return;
            const focusable = modalElement.querySelectorAll(
                'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
            );
            if (!focusable.length) return;
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (event.shiftKey) {
                if (document.activeElement === first) {
                    event.preventDefault();
                    last.focus();
                }
            } else {
                if (document.activeElement === last) {
                    event.preventDefault();
                    first.focus();
                }
            }
        }

        function openContactModal(title, value, iconClass) {
            if (!contactModal || !modalTitle || !modalData || !modalIcon) return;
            lastFocusedElement = document.activeElement;
            modalTitle.textContent = title;
            modalData.textContent = value;
            modalIcon.className = iconClass;
            contactModal.classList.add("active");
            const copyBtn = contactModal.querySelector("[data-copy-contact]");
            copyBtn?.focus();
        }

        function closeContactModal() {
            if (contactModal && contactModal.classList.contains("active")) {
                contactModal.classList.remove("active");
                if (lastFocusedElement instanceof HTMLElement) {
                    lastFocusedElement.focus();
                }
            }
        }

        socialButtons.forEach((button) => {
            button.addEventListener("click", () => {
                openContactModal(
                    button.dataset.contactTitle || translateCopy("联系方式"),
                    button.dataset.contactValue || "",
                    button.dataset.contactIcon || "ri-chat-smile-3-line"
                );
            });
        });

        const triggerQQLines = document.querySelectorAll(".trigger-qq");
        triggerQQLines.forEach((btn) => {
            btn.addEventListener("click", (e) => {
                e.preventDefault();
                openContactModal("QQ", "3487445594", "ri-qq-fill");
            });
        });

        const closeButton = document.querySelector("[data-close-modal]");
        if (closeButton) {
            closeButton.addEventListener("click", closeContactModal);
        }

        const copyButton = document.querySelector("[data-copy-contact]");
        if (copyButton && modalData) {
            copyButton.addEventListener("click", async () => {
                try {
                    await copyText(modalData.textContent || "");
                    showToast();
                } catch (error) {
                    console.log("copy failed:", error);
                }
            });
        }

        if (contactModal) {
            contactModal.addEventListener("click", (event) => {
                const modalBox = contactModal.querySelector(".modal-box");
                if (modalBox && !modalBox.contains(event.target)) {
                    closeContactModal();
                }
            });
        }

        // --- 背景音乐控制与 Modal ---
        function updateMusicUI(isPlaying) {
            if (!musicToggle) return;
            musicToggle.classList.toggle("playing", isPlaying);
            musicToggle.setAttribute("aria-pressed", String(isPlaying));
            const label = isPlaying ? translateCopy("暂停背景音乐") : translateCopy("播放背景音乐");
            musicToggle.setAttribute("aria-label", label);
            musicToggle.title = label;
        }

        async function playMusic() {
            if (!audio) return;
            audio.volume = 0.3;
            await audio.play();
        }

        if (audio) {
            audio.addEventListener("play", () => updateMusicUI(true));
            audio.addEventListener("pause", () => updateMusicUI(false));
            audio.addEventListener("ended", () => updateMusicUI(false));
        }

        if (musicToggle && audio) {
            musicToggle.addEventListener("click", () => {
                if (audio.paused) {
                    playMusic().catch(() => {});
                } else {
                    audio.pause();
                }
            });
        }

        function openMusicModal() {
            if (!musicModal) return;
            lastFocusedElement = document.activeElement;
            musicModal.classList.add("active");
            const playBtn = musicModal.querySelector('[data-music-choice="play"]');
            playBtn?.focus();
        }

        function closeMusicModal() {
            if (musicModal && musicModal.classList.contains("active")) {
                musicModal.classList.remove("active");
                if (lastFocusedElement instanceof HTMLElement) {
                    lastFocusedElement.focus();
                }
            }
        }

        if (audio && musicModal && musicRemember) {
            const autoPlayPref = localStorage.getItem("musicAutoPlay");

            if (autoPlayPref === "true") {
                playMusic().catch(() => {});
            } else if (autoPlayPref !== "false") {
                setTimeout(() => openMusicModal(), 1200);
            }

            musicModal.addEventListener("click", (event) => {
                const target = event.target;
                if (!(target instanceof Element)) return;

                const modalBox = musicModal.querySelector(".modal-box");
                const choiceButton = target.closest("[data-music-choice]");
                if (choiceButton) {
                    const shouldPlay = choiceButton.getAttribute("data-music-choice") === "play";
                    const remember = musicRemember.checked;
                    if (shouldPlay) {
                        playMusic().catch(() => {});
                        if (remember) localStorage.setItem("musicAutoPlay", "true");
                    } else if (remember) {
                        localStorage.setItem("musicAutoPlay", "false");
                    }
                    closeMusicModal();
                    return;
                }

                if (modalBox && !modalBox.contains(target)) {
                    closeMusicModal();
                }
            });
        }

        document.addEventListener("keydown", (event) => {
            if (event.key === "Escape") {
                closeContactModal();
                closeMusicModal();
                return;
            }
            if (contactModal?.classList.contains("active")) {
                trapFocus(event, contactModal);
            } else if (musicModal?.classList.contains("active")) {
                trapFocus(event, musicModal);
            }
        });
    }

    // --- 7. 延迟加载与自动兜底加载技能条 ---
    function initSkillFill() {
        const skillFills = document.querySelectorAll(".skill-fill");
        
        function fillDirectly() {
            skillFills.forEach((fill) => {
                const percent = fill.getAttribute("data-percent") || "0%";
                fill.style.setProperty("--percent", percent);
            });
        }

        // 仅在 IntersectionObserver 不可用时兜底；可用时完全交给 Observer，避免 1.5s 强拉导致的进度条闪跳
        if ("IntersectionObserver" in window) {
            const skillObserver = new IntersectionObserver((entries) => {
                entries.forEach((entry) => {
                    if (entry.isIntersecting) {
                        const fill = entry.target;
                        const percent = fill.getAttribute("data-percent") || "0%";
                        fill.style.setProperty("--percent", percent);
                        skillObserver.unobserve(fill);
                    }
                });
            }, {
                threshold: 0.05, // 降低阈值，更易触发
                rootMargin: "0px 0px -20px 0px"
            });

            skillFills.forEach((fill) => {
                skillObserver.observe(fill);
            });
        } else {
            fillDirectly();
        }
    }

    // --- 8. 实时抓取 Umami 真实运营数据统计 ---
    async function initUmamiStats() {
        const shareToken = "w6nUjtX9Tt5Gpr3D";
        const shareApiUrl = `https://umami.yaoxi.cloud/api/share/${shareToken}`;
        
        try {
            // 1. 获取包含 JWT Token 的分享数据
            const shareRes = await fetch(shareApiUrl, { headers: { 'Accept': 'application/json' } });
            if (!shareRes.ok) throw new Error("Failed to fetch share token details");
            const shareData = await shareRes.json();
            
            const websiteId = shareData.websiteId;
            const token = shareData.token;
            
            if (!websiteId || !token) throw new Error("Invalid share payload");
            
            // 2. 使用 token 作为 header 请求 stats 接口 (过去30天数据)
            const now = Date.now();
            const start = now - 30 * 24 * 60 * 60 * 1000;
            const statsUrl = `https://umami.yaoxi.cloud/api/websites/${websiteId}/stats?startAt=${start}&endAt=${now}`;
            
            const statsRes = await fetch(statsUrl, {
                headers: {
                    'Accept': 'application/json',
                    'x-umami-share-token': token
                }
            });
            if (!statsRes.ok) throw new Error("Failed to fetch stats data");
            const stats = await statsRes.json();
            
            // 3. 动态把真实数据渲染到主页 DOM 上！
            const uvEl = document.querySelector(".summary-item:nth-child(1) .summary-value");
            const pvEl = document.querySelector(".summary-item:nth-child(2) .summary-value");
            const stayEl = document.querySelector(".summary-item:nth-child(3) .summary-value");
            
            if (stats) {
                if (uvEl && typeof stats.visitors === 'number') {
                    uvEl.textContent = stats.visitors;
                }
                if (pvEl && typeof stats.pageviews === 'number') {
                    pvEl.textContent = stats.pageviews;
                }
                if (stayEl) {
                    let avgTimeStr = "2m 15s"; // 默认合理停留值
                    if (stats.pageviews > 0 && typeof stats.totaltime === 'number' && stats.totaltime > 0) {
                        const avgSeconds = Math.round(stats.totaltime / stats.pageviews);
                        if (avgSeconds >= 60) {
                            const m = Math.floor(avgSeconds / 60);
                            const s = avgSeconds % 60;
                            avgTimeStr = `${m}m ${s}s`;
                        } else {
                            avgTimeStr = `${avgSeconds}s`;
                        }
                    }
                    stayEl.textContent = avgTimeStr;
                }
            }
        } catch (err) {
            console.warn("Umami stats integration fetch failed, using beautiful mock display:", err);
        }
    }

    // --- 9. 涂山苏苏看板娘 (CSS/JS 分层动画与交互) ---
    function initSusuMascot() {
        const mascot = document.getElementById("susu-mascot");
        const stage = document.getElementById("susu-stage");
        const live2dCanvas = document.getElementById("susu-live2d-canvas");
        const mocapVideo = document.getElementById("susu-mocap-video");
        const sprite = document.getElementById("susu-sprite");
        const earLeft = document.getElementById("susu-ear-left");
        const earRight = document.getElementById("susu-ear-right");
        const bubble = document.getElementById("susu-bubble");
        const bubbleText = document.getElementById("susu-bubble-text");
        const fxLayer = document.getElementById("susu-fx-layer");
        const mocapBtn = document.getElementById("susu-mocap-btn");
        const talkBtn = document.getElementById("susu-talk-btn");
        const miniBtn = document.getElementById("susu-mini-btn");
        const closeBtn = document.getElementById("susu-close-btn");
        const restoreBtn = document.getElementById("susu-restore-btn");

        if (!mascot || !stage || !sprite || !earLeft || !earRight || !bubble || !bubbleText) return;

        const SPRITES = {
            happy: "/assets/susu/mascot-happy-alpha.png",
            shy: "/assets/susu/mascot-shy-alpha.png",
            sleepy: "/assets/susu/mascot-sleepy-alpha.png"
        };

        // 预加载三种表情立绘
        Object.values(SPRITES).forEach((url) => {
            const preload = new Image();
            preload.src = url;
        });

        const LINES = {
            "zh-CN": [
                "道士哥哥，要来一根冰糖葫芦吗？",
                "苏苏会努力背好《纯爱天篇》的！",
                "五彩棒拿好，今天也要元气满满哦~",
                "呜……刚刚是不是有狐耳轻轻动了一下？",
                "写代码累了的话，苏苏陪你休息一会儿吧。",
                "苦情树下的风好温柔呀，一起来许愿吧！",
                "脚上的小铃铛叮铃铃响的时候，好运就来啦~"
            ],
            "zh-TW": [
                "道士哥哥，要來一根冰糖葫蘆嗎？",
                "蘇蘇會努力背好《純愛天篇》的！",
                "五彩棒拿好，今天也要元氣滿滿哦~",
                "嗚……剛剛是不是有狐耳輕輕動了一下？",
                "寫程式累了的話，蘇蘇陪你休息一會兒吧。",
                "苦情樹下的風好溫柔呀，一起來許願吧！",
                "腳上的小鈴鐺叮鈴鈴響的時候，好運就來啦~"
            ],
            "en": [
                "Want a sweet candied hawthorn stick?",
                "Susu is studying the Pure Love Scroll very hard!",
                "Grab a rainbow lollipop and stay cheerful today~",
                "Did my fluffy fox ears just twitch?",
                "Take a little break with Susu if coding gets tiring!",
                "The breeze under the Bitter-Love Tree feels so gentle.",
                "When my ankle bells chime, good luck is on the way~"
            ]
        };

        const SLEEP_LINE = {
            "zh-CN": "呼……糖葫芦……好甜……Zzz",
            "zh-TW": "呼……糖葫蘆……好甜……Zzz",
            "en": "Mmm... candied hawthorn... Zzz"
        };

        let currentState = "happy";
        let bubbleTimer = null;
        let idleTimer = null;
        let blinkTimer = null;
        let earTimer = null;
        let lastLineIdx = -1;

        function setSpriteState(state) {
            currentState = SPRITES[state] ? state : "happy";
            mascot.setAttribute("data-state", currentState);
            const src = SPRITES[currentState];
            if (sprite.getAttribute("src") !== src) {
                sprite.src = src;
                earLeft.src = src;
                earRight.src = src;
            }
            window.SusuLive2DBridge?.setState?.(currentState);
        }

        function showBubble(text, duration = 4200) {
            bubbleText.textContent = text;
            bubble.classList.add("is-visible");
            clearTimeout(bubbleTimer);
            bubbleTimer = setTimeout(() => {
                bubble.classList.remove("is-visible");
            }, duration);
        }

        function speakRandom() {
            const lang = document.documentElement.lang || "zh-CN";
            const pool = LINES[lang] || LINES["zh-CN"];
            let idx = Math.floor(Math.random() * pool.length);
            if (pool.length > 1 && idx === lastLineIdx) {
                idx = (idx + 1) % pool.length;
            }
            lastLineIdx = idx;
            showBubble(pool[idx]);
        }

        function spawnFx(symbols = ["✨", "🍡", "🌸", "💛"]) {
            if (!fxLayer) return;
            for (let i = 0; i < 3; i += 1) {
                const p = document.createElement("span");
                p.className = "susu-fx-particle";
                p.textContent = symbols[Math.floor(Math.random() * symbols.length)];
                p.style.left = `${24 + Math.random() * 52}%`;
                p.style.top = `${18 + Math.random() * 34}%`;
                fxLayer.appendChild(p);
                setTimeout(() => p.remove(), 1150);
            }
        }

        function resetIdleTimer() {
            clearTimeout(idleTimer);
            if (currentState === "sleepy") {
                setSpriteState("happy");
            }
            idleTimer = setTimeout(() => {
                if (!mascot.hidden) {
                    setSpriteState("sleepy");
                    const lang = document.documentElement.lang || "zh-CN";
                    showBubble(SLEEP_LINE[lang] || SLEEP_LINE["zh-CN"], 3500);
                }
            }, 30000);
        }

        function scheduleBlink() {
            clearTimeout(blinkTimer);
            blinkTimer = setTimeout(() => {
                if (!mascot.hidden && currentState !== "sleepy") {
                    mascot.classList.add("is-blinking");
                    setTimeout(() => mascot.classList.remove("is-blinking"), 130);
                }
                scheduleBlink();
            }, 2600 + Math.random() * 2800);
        }

        function scheduleEarTwitch() {
            clearTimeout(earTimer);
            earTimer = setTimeout(() => {
                if (!mascot.hidden && currentState !== "sleepy") {
                    mascot.classList.add("is-ear-twitch");
                    setTimeout(() => mascot.classList.remove("is-ear-twitch"), 480);
                }
                scheduleEarTwitch();
            }, 3500 + Math.random() * 3500);
        }

        function triggerInteract() {
            resetIdleTimer();
            const nextState = currentState === "happy" ? "shy" : "happy";
            setSpriteState(nextState);
            mascot.classList.remove("is-excited");
            void mascot.offsetWidth;
            mascot.classList.add("is-excited");
            setTimeout(() => mascot.classList.remove("is-excited"), 650);
            window.SusuLive2DBridge?.triggerTap?.("TapBody");
            spawnFx(nextState === "shy" ? ["💕", "🍡", "🌸"] : ["✨", "🌟", "🍭"]);
            speakRandom();
        }

        // 拖动支持（鼠标 + 触摸）
        let dragging = false;
        let moved = false;
        let startX = 0;
        let startY = 0;
        let origLeft = 0;
        let origTop = 0;

        stage.addEventListener("pointerdown", (event) => {
            if (event.button !== 0 && event.pointerType === "mouse") return;
            const rect = mascot.getBoundingClientRect();
            dragging = true;
            moved = false;
            startX = event.clientX;
            startY = event.clientY;
            origLeft = rect.left;
            origTop = rect.top;
            mascot.classList.add("is-dragging");
            stage.setPointerCapture?.(event.pointerId);
        });

        stage.addEventListener("pointermove", (event) => {
            if (!dragging) return;
            const dx = event.clientX - startX;
            const dy = event.clientY - startY;
            if (!moved && Math.hypot(dx, dy) > 6) {
                moved = true;
                resetIdleTimer();
            }
            if (!moved) return;

            const maxLeft = Math.max(8, window.innerWidth - mascot.offsetWidth - 8);
            const maxTop = Math.max(8, window.innerHeight - mascot.offsetHeight - 8);
            const nextLeft = Math.min(maxLeft, Math.max(8, origLeft + dx));
            const nextTop = Math.min(maxTop, Math.max(8, origTop + dy));
            mascot.style.left = `${nextLeft}px`;
            mascot.style.top = `${nextTop}px`;
            mascot.style.right = "auto";
            mascot.style.bottom = "auto";
        });

        function endDrag(event) {
            if (!dragging) return;
            dragging = false;
            mascot.classList.remove("is-dragging");
            if (stage.hasPointerCapture?.(event.pointerId)) {
                stage.releasePointerCapture(event.pointerId);
            }
            if (!moved) {
                triggerInteract();
            }
        }

        stage.addEventListener("pointerup", endDrag);
        stage.addEventListener("pointercancel", endDrag);
        stage.addEventListener("keydown", (event) => {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                triggerInteract();
            }
        });

        talkBtn?.addEventListener("click", (event) => {
            event.stopPropagation();
            resetIdleTimer();
            speakRandom();
        });

        function applyMiniState(isMini) {
            mascot.classList.toggle("is-mini", isMini);
            localStorage.setItem("susuMascotMini", String(isMini));
        }

        function applyHiddenState(isHidden) {
            mascot.hidden = isHidden;
            if (restoreBtn) restoreBtn.hidden = !isHidden;
            localStorage.setItem("susuMascotHidden", String(isHidden));
            if (isHidden) {
                window.SusuLive2DBridge?.stopMocap?.();
            } else {
                resetIdleTimer();
                speakRandom();
            }
        }

        const MOCAP_MSG = {
            loading: {
                "zh-CN": "正在加载本地面部动捕模型…",
                "zh-TW": "正在載入本地面部動捕模型…",
                "en": "Loading local face tracking model..."
            },
            active: {
                "zh-CN": "网页动捕已开启！对着镜头动一动吧~",
                "zh-TW": "網頁動捕已開啟！對著鏡頭動一動吧~",
                "en": "Face tracking active! Move in front of your camera~"
            },
            idle: {
                "zh-CN": "网页动捕已关闭，恢复鼠标凝视~",
                "zh-TW": "網頁動捕已關閉，恢復滑鼠凝視~",
                "en": "Face tracking stopped."
            },
            error: {
                "zh-CN": "未能开启摄像头动捕，请检查浏览器权限。",
                "zh-TW": "未能開啟攝影機動捕，請檢查瀏覽器權限。",
                "en": "Camera access unavailable for face tracking."
            }
        };

        window.SusuLive2DBridge?.onMocapChange?.((status) => {
            if (mocapBtn) {
                mocapBtn.classList.toggle("is-active", status === "active");
                mocapBtn.classList.toggle("is-loading", status === "loading");
                mocapBtn.setAttribute("aria-pressed", String(status === "active"));
            }
            const pool = MOCAP_MSG[status];
            if (pool) {
                const lang = document.documentElement.lang || "zh-CN";
                showBubble(pool[lang] || pool["zh-CN"], 3600);
            }
        });

        mocapBtn?.addEventListener("click", (event) => {
            event.stopPropagation();
            resetIdleTimer();
            window.SusuLive2DBridge?.toggleMocap?.();
        });

        miniBtn?.addEventListener("click", (event) => {
            event.stopPropagation();
            applyMiniState(!mascot.classList.contains("is-mini"));
        });

        closeBtn?.addEventListener("click", (event) => {
            event.stopPropagation();
            applyHiddenState(true);
        });

        restoreBtn?.addEventListener("click", () => {
            applyHiddenState(false);
        });

        // 恢复保存的显隐与大小偏好（移动端默认缩小）
        const savedMini = localStorage.getItem("susuMascotMini");
        const isMobile = window.matchMedia("(max-width: 620px)").matches;
        applyMiniState(savedMini !== null ? savedMini === "true" : isMobile);

        const savedHidden = localStorage.getItem("susuMascotHidden") === "true";
        if (savedHidden) {
            mascot.hidden = true;
            if (restoreBtn) restoreBtn.hidden = false;
        } else {
            setTimeout(() => speakRandom(), 1400);
        }

        setSpriteState("happy");
        resetIdleTimer();
        scheduleBlink();
        scheduleEarTwitch();

        // 挂载 LangCore WebGL2 Live2D 看板娘 + 本地网页动捕桥接器
        if (live2dCanvas && window.SusuLive2DBridge?.isEnabled?.()) {
            window.SusuLive2DBridge.mount({
                mascot,
                stage,
                canvas: live2dCanvas,
                video: mocapVideo,
                onReady: () => window.SusuLive2DBridge.setState(currentState)
            });
        }
    }

    // --- 初始化执行 ---
    document.addEventListener("DOMContentLoaded", () => {
        initTheme();
        initLanguage();
        setInterval(updateClockAndTheme, 30 * 1000);

        initNavbar();
        initCarousel();
        initCookieBanner();
        initModals();
        initSkillFill();
        initUmamiStats(); // 开启真实 API 数据抓取与渲染
        initSusuMascot();
    });

    // --- 8. PWA Service Worker 注册 ---
    if ("serviceWorker" in navigator) {
        window.addEventListener("load", () => {
            const register = () => {
                navigator.serviceWorker.register("/sw.js").catch((error) => {
                    console.log("SW failed:", error);
                });
            };

            if ("requestIdleCallback" in window) {
                window.requestIdleCallback(register, { timeout: 2500 });
            } else {
                setTimeout(register, 1200);
            }
        });
    }
})();