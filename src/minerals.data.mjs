// 矿物数据（原型阶段）：晶系 → 矿物 → 外形 → 单形
// 约定：
//   forms[].hkl      3 指数（六方/三方系内部用 3 指数，显示用 idx 字段的 4 指数）
//   forms[].k        该单形到晶体中心的距离倍率，1 = 唐奈-哈克近似
//   twin             双晶：mode 'mirror'（双晶面反射）或 'axis'（二次轴旋转 180°）
//   confidence       晶胞参数置信度：high / medium / low（M4b 要逐条对来源复核）
//   source           参数出处；标"待核"的进 pending 清单，不进正式版
//   luster / transp  默认光泽与通透度（2026-10-24 按 Mindat / Handbook of Mineralogy 的
//                    标准光泽描述校准；透明度口径两条：无色/浅色品种按最高品级取全透明，
//                    彩色品种（紫水晶、萤石）按常见品级取半透明——彩色的全透明太罕见）

export const SYSTEMS = [
  { id: "cubic",      zh: "等轴", en: "Isometric",   note: "a = b = c，α = β = γ = 90°" },
  { id: "tetragonal", zh: "四方", en: "Tetragonal",  note: "a = b ≠ c，α = β = γ = 90°" },
  { id: "hexagonal",  zh: "六方", en: "Hexagonal",   note: "a = b ≠ c，α = β = 90°，γ = 120°" },
  { id: "trigonal",   zh: "三方", en: "Trigonal",    note: "六方轴另取，或 a = b = c，α = β = γ ≠ 90°" },
  { id: "orthorhombic", zh: "斜方", en: "Orthorhombic", note: "a ≠ b ≠ c，α = β = γ = 90°" },
  { id: "monoclinic", zh: "单斜", en: "Monoclinic",  note: "a ≠ b ≠ c，α = γ = 90°，β ≠ 90°" },
  { id: "triclinic",  zh: "三斜", en: "Triclinic",   note: "a ≠ b ≠ c，α ≠ β ≠ γ ≠ 90°" },
];

export const MINERALS = [
  {
    id: "fluorite",
    photo: { "file": "fluorite.jpg", "caption": "绿色八面体萤石晶体（Carles Millan）", "credit": "CarlesMillan", "license": "CC BY-SA 3.0", "url": "https://commons.wikimedia.org/wiki/File:3192M-fluorite1.jpg" },
  defColor: "#4fae7a",
  luster: "glass", transp: "transl", inclusion: "pyrite",   // 玻璃光泽；彩色萤石常见半透明（全透明的是无色光学级）
    zh: "萤石", en: "Fluorite", formula: "CaF₂",
    system: "cubic", pointGroup: "m-3m",
    confidence: "high", source: "a = 5.4626 Å（Webmineral / Dana）",
    cell: { a: 5.4626, b: 5.4626, c: 5.4626, alpha: 90, beta: 90, gamma: 90 },
    cellText: "a = b = c = 5.4626 Å，α = β = γ = 90°",
    colors: [
      { zh: "无色", en: "Colorless", hex: "#dfe8ee" },
      { zh: "绿色", en: "Green",     hex: "#4fae7a" },
      { zh: "紫色", en: "Purple",    hex: "#8a63b8" },
      { zh: "莓红", en: "Red",       hex: "#b04a6e" },
      { zh: "蓝色", en: "Blue",      hex: "#4a7fc1" },
      { zh: "蓝紫", en: "Blue-lilac", hex: "#6b7ed0" },
    ],
    intro: {
      zh: "等轴晶系最典型的矿物，立方体、八面体与两者的聚形都常见；尖晶石律是两个立方体沿 [111] 互相穿插，是「贯穿双晶」的标准案例。",
      en: "The textbook cubic mineral: cube, octahedron and their combination all occur; the spinel law is two cubes interpenetrating along [111], the type example of a penetration twin.",
    },
    about: {
      zh: "自然界颜色最杂的矿物之一，紫、绿、蓝、黄都能长，而且常常一块晶体上带好几种色带。加热到一定温度会发出荧光——荧光灯名字的由来就是它。质软、性脆，是最适合当「结晶学教材」的矿物。",
      where: "英国 Cumberland（老牌紫萤石）、中国湖南桃林与内蒙古；墨西哥、美国伊利诺伊都有名坑。",
      hard: "4（小刀一划就白，软到不能做首饰）",
      spot: "立方体 + 八面体 + 四组完全解理；紫绿相间的色带最招人喜欢。",
    },
    habits: [
      { id: "cube", zh: "立方体", en: "Cube", forms: [{ hkl: [1, 0, 0], k: 1, idx: "{100}", zh: "立方体", en: "Cube" }] },
      { id: "octahedron", zh: "八面体", en: "Octahedron", forms: [{ hkl: [1, 1, 1], k: 1, idx: "{111}", zh: "八面体", en: "Octahedron" }] },
      {
        id: "cuboctahedron", zh: "立方-八面体聚形", en: "Cube + octahedron",
        forms: [   // SMORF Fluorite_001：{100}/{111} 等面距（k 都 = 0.127，即 {111} k=1.0）
          { hkl: [1, 0, 0], k: 1, idx: "{100}", zh: "立方体", en: "Cube" },
          { hkl: [1, 1, 1], k: 1.0, idx: "{111}", zh: "八面体", en: "Octahedron" },
        ],
      },
      {   // SMORF Fluorite_D4 / MH103「Penetration twin on [111]」——两立方体沿 [111] 互插
        id: "penetration-twin", zh: "贯穿双晶 [111]", en: "Penetration twin [111]",
        note: "萤石最著名的双晶：两个立方体沿共有的 [111] 体对角线互相穿插（SMORF Fluorite_D4 / MH103「Penetration twin on [111]」）。双晶操作是绕 [111] 的 180° 二次轴；因立方体自身绕该轴有 120° 对称，等价于两个体相对转动 60°。两个体的 <100> 棱方向夹角 arccos(−1/3) = 109°28′。注意：这不是尖晶石律——尖晶石律是 {111} 面接触双晶（见钻石与尖晶石）。",
        twin: { mode: "axis", axis: [1, 1, 1], angle: 109.471,
          demo: {
            names: ["单体 A", "单体 B", "穿插视图", "贯穿双晶"],
            steps: [
              "单体 A：萤石立方体 {100}——贯穿双晶的第一个个体",
              "单体 B：绕 [111] 体对角线旋转 180°（等价于相对转 60°）后的同形晶体",
              "两晶体穿插结合——半透明视图显示穿插关系（<100> 棱夹角 109°28′）",
              "贯穿双晶 [111]：两个立方体沿 [111] 互相穿插——萤石最常见的双晶",
            ],
          } },
        forms: [
          { hkl: [1, 0, 0], k: 1, idx: "{100}", zh: "立方体", en: "Cube" },
        ],
      },
      {   // 尖晶石律：{111} 面双晶——八面体沿 {111} 成分面切开、前半绕 [111] 法线转 180° 拼回（切转模型）
        id: "spinel-twin", zh: "尖晶石律双晶", en: "Spinel-law twin",
        note: "尖晶石律：{111} 面双晶——八面体沿 {111} 成分面切成两半，前半绕 [111] 法线转 180° 拼回（Wikipedia Spinel_twin 图的切转模型）：凸出的晶尖被成分面截掉，赤道接缝一周是锯齿状凹入棱。天然晶体常压扁成三角板状。萤石、钻石、尖晶石中最常见。",
        twin: { mode: "axis", axis: [1, 1, 1], angle: 180, halfTwin: true,
          demo: {
            names: ["单体 A", "单体 B", "切转视图", "尖晶石律"],
            steps: [
              "单体 A：萤石八面体 {111}——尖晶石律双晶的第一个个体",
              "单体 B：绕 [111] 法线旋转 180°——与 A 相差 60° 取向",
              "切转视图——两完整体半透明叠置：成分面切开、前半转 180° 拼回",
              "尖晶石律双晶：晶尖被 {111} 成分面截掉，接缝处留下锯齿状凹入棱",
            ],
          } },
        forms: [
          { hkl: [1, 1, 1], k: 1, idx: "{111}", zh: "八面体", en: "Octahedron" },
        ],
      },
    ],
    localities: [
      {   // 阿尔卑斯红萤石（用户三段参考视频：alandhart / Ziga Mineral / Mont Blanc cristallier）
        id: "binntal",
        photo: { "file": "spec_fluorite_binntal.jpg", "caption": "粉色八面体萤石与冰长石——瑞士 Uri Göscheneralp 参考照（非宾河谷本产地）", "credit": "Robert M. Lavinsky", "license": "CC BY-SA 3.0", "url": "https://commons.wikimedia.org/wiki/File:Fluorite-Adularia-209741.jpg", "ref": "参考照：瑞士 Uri Göscheneralp 萤石，非宾河谷本产地" },
        zh: "瑞士 · 宾河谷（阿尔卑斯）", en: "Binn Valley, Valais, Swiss Alps",
        style: "octahedral", styleZh: "八面体阶梯",
        habitId: "octahedron",
        setup: {
          base: "matrix", bg: "black", zoom: 0.52, sizeCM: 4,
          rig: "showcase", ambK: 0.75, transp: "clear",
          color: "#b04a6e",                        // 莓紫红：阳光下内部透红的高彩
          matrixCol: [0.73, 0.72, 0.69],           // 白云石-石英围岩
          extras: [                                 // 白水晶柱伴生（阿尔卑斯型脉）
            { mineralId: "quartz", habitId: "prismatic", pos: [0.66, 0, -0.30], scale: 0.5, yaw: 18 },
            { mineralId: "quartz", habitId: "prismatic", pos: [-0.58, 0, 0.34], scale: 0.38, yaw: -25 },
          ],
        },
        text: {
          zh: "阿尔卑斯山脊裂隙型矿床的镇山之宝：深莓红色的八面体萤石，晶棱常呈阶梯状生长，透明度极高——阳光下整颗晶体像一块红玻璃。与白色白云石、清澈水晶同生，采自海拔两千多米的岩缝，由被称为 cristallier 的阿尔卑斯采晶人徒手凿出。宾河谷是世界公认的红萤石圣地。",
          en: "The treasure of Alpine cleft deposits: deep raspberry-red octahedral fluorite with stepped edges and superb transparency, found with white dolomite and rock crystal at over 2,000 m, collected by hand by the Alpine cristalliers. The Binn Valley is the world's shrine of red fluorite.",
        },
        features: ["莓红色", "八面体阶梯", "白云石-水晶共生", "阿尔卑斯裂隙型"],
        source: "Mindat Binntal；用户参考视频（alandhart / Ziga Mineral / Mont Blanc cristallier）",
        confidence: "medium", checked: "2026-10",
      },
      {   // 新疆蓝紫阶梯萤石（liminerals 视频：11×8.6×6.7cm，stepped fluorite + dolomite）
        id: "xinjiang",
        photo: { "file": "spec_fluorite_xinjiang.jpg", "caption": "紫色萤石晶簇，新疆可可托海 3 号伟晶岩（Robert M. Lavinsky）", "credit": "Robert M. Lavinsky", "license": "CC BY-SA 3.0", "url": "https://commons.wikimedia.org/wiki/File:Fluorite-57256.jpg" },
        zh: "中国 · 新疆", en: "Xinjiang, China",
        style: "stepped", styleZh: "阶梯聚形",
        habitId: "cuboctahedron",                  // 立方+八面聚形=阶梯观感
        setup: {
          base: "matrix", bg: "black", zoom: 0.5, sizeCM: 11,   // 实测 11×8.6×6.7cm
          rig: "showcase", ambK: 0.7, transp: "transl",
          color: "#6b7ed0",                        // 蓝中带紫
          matrixCol: [0.75, 0.74, 0.71],           // 白云石围岩
          extras: [                                 // 白云石（白色菱面体，以方解石菱面体近似）
            { mineralId: "calcite", habitId: "rhombohedron", pos: [0.72, 0, 0.26], scale: 0.42, yaw: 30 },
            { mineralId: "calcite", habitId: "rhombohedron", pos: [-0.60, 0, -0.34], scale: 0.34, yaw: -18 },
          ],
        },
        text: {
          zh: "新疆可可托海 3 号伟晶岩脉的萤石：立方体被大量修饰，六方与立方的次级晶头反复交替生长，形成层层收拢的阶梯状轮廓，颜色在蓝紫与深紫之间。白色白云石菱面体、石英可与之共生，对比强烈。这一产区的大块精品多出自早年偶得的一小批——图中这件是其中最大的一件（27×14×6.9 cm），如今好标本一票难求。",
          en: "Fluorite from the Koktokay No. 3 pegmatite, Xinjiang: heavily modified cubes whose hexagonal and cubic sub-terminations grow in alternating tiers, building up stepped, terraced outlines, with colours running from blue-violet to deep purple. White dolomite rhombohedra and quartz may accompany the fluorite for strong contrast. The large fine pieces from this locality came from a small batch that surfaced years ago — the specimen shown is the largest of them (27 × 14 × 6.9 cm) — and good specimens are now very hard to find.",
        },
        features: ["蓝紫色", "阶梯状聚形", "白云石共生", "大块标本罕见"],
        source: "liminerals 视频（尺寸 11×8.6×6.7cm）+ Mindat Xinjiang",
        confidence: "medium", checked: "2026-10",
      },
    ],
  },
  {
    id: "pyrite",
    photo: { "file": "pyrite.jpg", "caption": "黄铁矿立方体晶簇，秘鲁 Huanzala（Ivar Leidus）", "credit": "Ivar Leidus", "license": "CC BY-SA 4.0", "url": "https://commons.wikimedia.org/wiki/File:Pyrite_-_Huanzala_mine,_Huallanca,_Bolognesi,_Ancash,_Peru.jpg" },
  defColor: "#c9a227",
  luster: "metallic", transp: "opaque", inclusion: "none",   // 金属光泽、天然不透明（唯一例外，不用改）
    zh: "黄铁矿", en: "Pyrite", formula: "FeS₂",
    system: "cubic", pointGroup: "m-3",
    confidence: "high", source: "a = 5.417 Å（Dana）",
    cell: { a: 5.417, b: 5.417, c: 5.417, alpha: 90, beta: 90, gamma: 90 },
    cellText: "a = b = c = 5.417 Å，α = β = γ = 90°",
    colors: [
      { zh: "亮铜黄", en: "Brass yellow", hex: "#c9a227" },
      { zh: "虹彩", en: "Iridescent", hex: "#8e9aa8" },
    ],
    about: {
      zh: "「愚人金」的正主就是它——比黄金更亮、更黄，但硬且脆，小刀一划就碎，比重也没金子大。最常见的面貌是带条纹的立方体，或者立方体被五角十二面体的面切掉棱之后形成的「立方体+五角十二面体」聚形。",
      where: "西班牙 Navajún（完美立方体）、秘鲁 Huanzala；国内广西、湖南也有。热液矿床和煤层里最常见。",
      hard: "6–6.5（比小刀硬，比石英软）",
      spot: "颜色铜黄到亮白、表面常有平行条纹、条痕是绿黑色——划一下瓷板看条痕，一眼分开真假。",
    },
    intro: {
      zh: "等轴晶系里最典型的金属光泽矿物：{210} 五角十二面体是它的招牌单形，立方体面上常见的平行条纹是双晶或生长台阶留下的。",
      en: "The classic metallic-looking cubic mineral: {210} pyritohedron is its signature form, and the parallel striations on cube faces are twinning or growth steps.",
    },
    habits: [
      { id: "cube", zh: "带条纹的立方体", en: "Striated cube", forms: [{ hkl: [1, 0, 0], k: 1, idx: "{100}", zh: "立方体", en: "Cube" }] },
      {
        id: "pyritohedron", zh: "五角十二面体", en: "Pyritohedron",
        forms: [{ hkl: [2, 1, 0], k: 1, idx: "{210}", zh: "五角十二面体", en: "Pyritohedron" }],
      },
      {   // SMORF Pyrite_008：{210}:{110}:{111} 面距比 1.372:1:1.18（k=d_SMORF/d_hkl）
        id: "smorf-combo", zh: "三形聚晶（SMORF）", en: "Triform (SMORF)",
        note: "五角十二面体为主，八面体与立方体截棱——Goldschmidt 图谱 Pyrite_008 的实测比例。",
        forms: [
          { hkl: [2, 1, 0], k: 0.566, idx: "{210}", zh: "五角十二面体", en: "Pyritohedron" },
          { hkl: [1, 1, 1], k: 0.377, idx: "{111}", zh: "八面体", en: "Octahedron" },
          { hkl: [1, 1, 0], k: 0.261, idx: "{110}", zh: "菱形十二面体", en: "Dodecahedron" },
        ],
      },
      {
        id: "combo", zh: "立方体 + 五角十二面体", en: "Cube + pyritohedron",
        note: "真实黄铁矿最常见的面貌：立方体的 12 条棱被 {210} 五角十二面体的面一道道切掉。注意 k 要大于 2——{210} 的唐奈-哈克距离只有 {100} 的 1/√5，k=1 时五角十二面体整个缩在立方体里面，一个面都看不见。",
        forms: [
          { hkl: [1, 0, 0], k: 1, idx: "{100}", zh: "立方体", en: "Cube" },
          { hkl: [2, 1, 0], k: 2.4, idx: "{210}", zh: "五角十二面体", en: "Pyritohedron" },
        ],
      },
      {
        id: "iron-cross", zh: "铁十字双晶", en: "Iron-cross twin",
        note: "两个五角十二面体以 {110} 为双晶面互相穿插，从某个方向看正好是个十字——德国 Harz 山脉的老矿工把它当护身符。",
        twin: { mode: "mirror", plane: [1, 1, 0],
          demo: {
            names: ["单体 A", "单体 B", "穿插视图", "铁十字"],
            steps: [
              "单体 A：黄铁矿五角十二面体 {210}——铁十字双晶的第一个个体",
              "单体 B：同一晶形，反射 {110} 后到达双晶位置（与 A 穿插 90°）",
              "两晶体穿插结合——半透明视图显示穿插关系（{210} 面互相垂直）",
              "铁十字双晶：两个五角十二面体 {210} 以 90° 穿插形成十字",
            ],
          } },
        forms: [
          { hkl: [2, 1, 0], k: 1, idx: "{210}", zh: "五角十二面体", en: "Pyritohedron" },
        ],
      },
      {   // 尖晶石律双晶（黄铁矿）：两个五角十二面体绕 [111] 穿插
        id: "spinel-twin", zh: "尖晶石律双晶", en: "Spinel-law twin",
        note: "双晶操作绕 [111] 转 180°；因五角十二面体自身绕该轴有 120° 对称，等价于两个体相对转动 60°。两个体的 {210} 面法线夹角 109°28′（arccos(−1/3)）。",
        twin: { mode: "axis", axis: [1, 1, 1], angle: 109.471,
          demo: {
            names: ["单体 A", "单体 B", "穿插视图", "尖晶石律"],
            steps: [
              "单体 A：黄铁矿五角十二面体 {210}——尖晶石律双晶的第一个个体",
              "单体 B：绕 [111] 轴旋转 180°（等价于相对转 60°）后的同形晶体",
              "两晶体穿插结合——半透明视图显示穿插关系（{210} 面法线夹角 109°28′）",
              "尖晶石律双晶：两个五角十二面体沿 [111] 互相穿插——黄铁矿常见双晶",
            ],
          } },
        forms: [
          { hkl: [2, 1, 0], k: 1, idx: "{210}", zh: "五角十二面体", en: "Pyritohedron" },
        ],
      },
    ],
    localities: [
      {
        id: "navajun",
        photo: { "file": "spec_pyrite_navajun.jpg", "caption": "黄铁矿立方体，西班牙 Navajún（JJ Harrison）", "credit": "JJ Harrison", "license": "CC BY-SA 3.0", "url": "https://commons.wikimedia.org/wiki/File:Pyrite_from_Ampliaci%C3%B3n_a_Victoria_Mine,_Navaj%C3%BAn,_La_Rioja,_Spain_2.jpg" },
        zh: "西班牙 · 拉里奥哈 Navajún", en: "Navajún, La Rioja, Spain",
        style: "penetration", styleZh: "穿插连晶",
        habitId: "cube",
        setup: {
          base: "matrix", bg: "black", zoom: 0.5, sizeCM: 15,     // matrix：灰绿色泥灰岩基岩，晶体底埋入丘中
          rig: "showcase", ambK: 0.55,                // 展示灯：暗环境、暖强主光——镜面金属不被亮背景洗白
          extras: [
            // 构图对照实拍标本（fineartminerals 视频）：主晶体旁一左一右两颗
            // 中立方体、前下方一小簇——各晶面朝向不同，底部埋进泥灰岩里
            { mineralId: "pyrite", habitId: "cube", pos: [1.02, 0, 0.40], scale: 0.70, yaw: 26 },
            { mineralId: "pyrite", habitId: "cube", pos: [-1.00, 0, 0.22], scale: 0.58, yaw: -44 },
            { mineralId: "pyrite", habitId: "cube", pos: [0.12, 0, -0.82], scale: 0.40, yaw: 9 },
          ],
        },
        text: {
          zh: "下白垩统泥灰岩里的世界级黄铁矿产地：立方体棱线锋利、晶面如镜，边长 3–5 cm 常见，Mindat 记录最大超过 15 cm。晶体以各种朝向从灰绿色泥灰岩基岩里长出，底部约三分之一嵌在基质里，常两三颗互相穿插连生——镜面里映出的天空近中性白，暗面却是深青铜色。矿山（Ampliación a Victoria）至今仍专为采集标本而季节性开采。",
          en: "A world-class pyrite source in Lower Cretaceous marls: mirror-faced, razor-edged cubes, commonly 3-5 cm on a side and up to 15+ cm. Cubes grow out of the gray-green marl matrix at all orientations, their lower third embedded; two or three often interpenetrate. Mirror faces reflect the sky near-white while shaded faces read deep bronze. The Ampliación a Victoria mine is still worked seasonally solely for specimens.",
        },
        features: ["镜面立方体", "穿插连晶", "灰绿泥灰岩基岩"],
        source: "Mindat loc-7116 / locentry-656314；McDougall Minerals（Navajún 专文）",
        confidence: "high", checked: "2026-10",
      },
      {
        id: "huanzala",
        photo: { "file": "spec_pyrite_huanzala.jpg", "caption": "黄铁矿晶群，秘鲁 Huanzala 矿（索邦大学矿物收藏，Marie-Lan Taÿ Pamart 摄）", "credit": "Marie-Lan Taÿ Pamart", "license": "CC BY 4.0", "url": "https://commons.wikimedia.org/wiki/File:Pyrite_Huanzala_Mine_Min%C3%A9raux_SU.jpg" },
        zh: "秘鲁 · 安卡什 Huanzala", en: "Huanzala Mine, Huallanca, Áncash, Peru",
        style: "cluster", styleZh: "晶簇",
        habitId: "pyritohedron",
        setup: {
          // 黑底标本照 + 浅灰白围岩（Huanzala 标本多产自石英-白云石脉）：展示灯的
          // 暗面在黑底上自然吸收——亮纸面下金属背光面会黑成"一圈黑矿"（用户反馈）
          base: "matrix", bg: "black", zoom: 0.52, sizeCM: 6,
          rig: "showcase", ambK: 0.55, matrixCol: [0.72, 0.70, 0.66],
          extras: [
            { mineralId: "pyrite", habitId: "combo", pos: [0.82, 0, -0.25], scale: 0.75, yaw: 28 },
            { mineralId: "pyrite", habitId: "cube", pos: [-0.72, 0, 0.28], scale: 0.5, yaw: -74 },
          ],
        },
        text: {
          zh: "高海拔多金属铅锌矿山，却是秘鲁出产精品矿物标本最多的矿山之一（Rock Currier 语）。黄铁矿晶面锋利、光泽极亮，五角十二面体发育，常见立方体 + 五角十二面体聚形；在石英脉里与萤石、白云石、黄铜矿共生。标本多为几厘米的迷你精品，与其说「大」不如说「精」。",
          en: "A high-altitude Pb-Zn mine that is among Peru's top producers of fine specimens (Rock Currier). Pyrite is razor sharp and highly lustrous, pyritohedra well developed, often as cube + pyritohedron combinations in quartz veins with fluorite, dolomite and chalcopyrite. Miniature-sized but exquisite.",
        },
        features: ["五角十二面体", "锋利光亮", "多金属共生"],
        source: "Mindat loc-5783 / locentry-31548",
        confidence: "high", checked: "2026-10",
      },
    ],
  },
  {
    id: "diamond",
    photo: { "file": "diamond.jpg", "caption": "八面体金刚石晶体，0.7 ct（Tõnu Pani）", "credit": "Tõnu Pani", "license": "CC BY 4.0", "url": "https://commons.wikimedia.org/wiki/File:Diamond_crystal,_0,7_ct.jpg" },
  defColor: "#eef4f8",
  luster: "adamantine", transp: "clear", inclusion: "none",  // 金刚光泽（adamantine 的命名来源）；宝石级透明
    zh: "钻石（金刚石）", en: "Diamond", formula: "C",
    system: "cubic", pointGroup: "m-3m",
    confidence: "high", source: "a = 3.5670 Å（Dana）",
    cell: { a: 3.5670, b: 3.5670, c: 3.5670, alpha: 90, beta: 90, gamma: 90 },
    cellText: "a = b = c = 3.5670 Å，α = β = γ = 90°",
    colors: [
      { zh: "无色", en: "Colorless", hex: "#eef4f8" },
      { zh: "淡黄", en: "Pale yellow", hex: "#e6d9a8" },
      { zh: "蓝", en: "Blue", hex: "#9fc0d8" },
    ],
    about: {
      zh: "地球上最硬的天然矿物。它硬到只能被自己划伤，所以琢磨全靠钻石粉。天然钻石大多数长得并不「规则」——八面体最常见，但往往曲面化、圆嘟嘟的。",
      where: "南非金伯利（金伯利岩筒）、俄罗斯雅库特、澳大利亚阿盖尔（粉钻）；现在市面上一大半是人工合成的。",
      hard: "10（莫氏硬度老大，定义它就是 10）",
      spot: "金刚光泽——一种「亮到像自己发光」的光；硬度 10 + 划得动刚玉（红蓝宝）就能定。",
    },
    intro: {
      zh: "等轴晶系里折射率最高的矿物（n = 2.42），金刚光泽的名字就是从它来的。{111} 八面体是最常见的天然晶形，{110} 菱形十二面体与曲面八面体也常见。",
      en: "The cubic mineral with the highest refractive index (n = 2.42) — the very mineral \"adamantine lustre\" is named after. {111} octahedra dominate; {110} dodecahedra and curved octahedra also occur.",
    },
    habits: [
      {
        id: "octahedron", zh: "八面体", en: "Octahedron",
        forms: [{ hkl: [1, 1, 1], k: 1, idx: "{111}", zh: "八面体", en: "Octahedron" }],
      },
      {   // 尖晶石律：{111} 面双晶——钻石三角薄片双晶（macle）的 laws
        id: "spinel-twin", zh: "尖晶石律双晶", en: "Spinel-law twin",
        note: "尖晶石律：{111} 面双晶——八面体沿 {111} 成分面切成两半，前半绕 [111] 法线转 180° 拼回（Wikipedia Spinel_twin 图的切转模型）：晶尖被成分面截掉，接缝呈锯齿状凹入棱。钻石的三角薄片双晶（macle）即此律的扁平形态，三角面常见凹坑与生长纹。",
        twin: { mode: "axis", axis: [1, 1, 1], angle: 180, halfTwin: true,
          demo: {
            names: ["单体 A", "单体 B", "切转视图", "尖晶石律"],
            steps: [
              "单体 A：钻石八面体 {111}——尖晶石律双晶的第一个个体",
              "单体 B：绕 [111] 法线旋转 180°——与 A 相差 60° 取向",
              "切转视图——两完整体半透明叠置：成分面切开、前半转 180° 拼回",
              "尖晶石律双晶：晶尖被成分面截掉——钻石（金刚石）的三角薄片双晶 macle 即此律",
            ],
          } },
        forms: [
          { hkl: [1, 1, 1], k: 1, idx: "{111}", zh: "八面体", en: "Octahedron" },
        ],
      },
      {
        id: "dodecahedron", zh: "菱形十二面体", en: "Rhombic dodecahedron",
        forms: [{ hkl: [1, 1, 0], k: 1, idx: "{110}", zh: "菱形十二面体", en: "Rhombic dodecahedron" }],
      },
      {   // SMORF Diamond_107：{111}+{100} 等面距（经典钻石晶体轮廓）
        id: "smorf-cubeoct", zh: "八面体 + 立方体（SMORF）", en: "Octahedron + cube (SMORF)",
        forms: [
          { hkl: [1, 1, 1], k: 1, idx: "{111}", zh: "八面体", en: "Octahedron" },
          { hkl: [1, 0, 0], k: 0.578, idx: "{100}", zh: "立方体", en: "Cube" },
        ],
      },
      {
        id: "combo", zh: "八面体 + 菱形十二面体", en: "Octahedron + dodecahedron",
        forms: [
          { hkl: [1, 1, 1], k: 1, idx: "{111}", zh: "八面体", en: "Octahedron" },
          { hkl: [1, 1, 0], k: 1.35, idx: "{110}", zh: "菱形十二面体", en: "Rhombic dodecahedron" },
        ],
      },
    ],
  },
  {
    id: "garnet",
    photo: { "file": "garnet.jpg", "caption": "钙铁榴石晶簇（Moha112100）", "credit": "Moha112100", "license": "CC BY-SA 3.0", "url": "https://commons.wikimedia.org/wiki/File:Garnet_Andradite20.jpg" },
  defColor: "#8e2b33",
  luster: "glass", transp: "clear", inclusion: "rutile",     // 铁铝榴石：玻璃光泽（Mindat: Vitreous，有的文献记树脂光泽），不是金刚
    zh: "石榴石", en: "Garnet", formula: "Fe₃Al₂(SiO₄)₃",
    system: "cubic", pointGroup: "m-3m",
    confidence: "high", source: "铁铝榴石 a = 11.526 Å（Dana）",
    cell: { a: 11.526, b: 11.526, c: 11.526, alpha: 90, beta: 90, gamma: 90 },
    cellText: "a = b = c = 11.526 Å（铁铝榴石），α = β = γ = 90°",
    colors: [
      { zh: "深红", en: "Deep red", hex: "#8e2b33" },
      { zh: "黑红", en: "Dark red", hex: "#6a1420" },          // 铁铝榴石：大晶体常黑红
      { zh: "橙红", en: "Orange",  hex: "#b5651d" },
      { zh: "橙黄", en: "Orange-yellow", hex: "#e39a22" },     // 锰铝榴石
      { zh: "翠绿", en: "Demantoid green", hex: "#46a030" },   // 翠榴石（钙铁榴石）
    ],
    about: {
      zh: "一个大家族的统称（铁铝榴石、镁铝榴石、钙铝榴石……），化学式像，晶系却几乎都落在等轴。颗粒小的时候像一捧红砂，大的能长成拳头大的菱形十二面体。",
      where: "巴西、印度、斯里兰卡（冲积砂矿）；国内河北、内蒙也有。",
      hard: "6.5–7.5（比小刀硬，做磨料用）",
      spot: "等轴晶系 + 菱形十二面体/四角三八面体，颜色红到绿到黑都有，玻璃到金刚光泽。",
    },
    intro: {
      zh: "与萤石同晶系、不同单形：菱形十二面体 {110} 与四角三八面体 {211} 是它的招牌，二者常组成聚形。",
      en: "Same system as fluorite, different forms: the dodecahedron {110} and the trapezohedron {211} are its signatures, often combined.",
    },
    habits: [
      { id: "dodecahedron", zh: "菱形十二面体", en: "Dodecahedron", forms: [{ hkl: [1, 1, 0], k: 1, idx: "{110}", zh: "菱形十二面体", en: "Dodecahedron" }] },
      { id: "trapezohedron", zh: "四角三八面体", en: "Trapezohedron", forms: [{ hkl: [2, 1, 1], k: 1, idx: "{211}", zh: "四角三八面体", en: "Trapezohedron" }] },
      {   // SMORF Garnet_02：{110} 主 + {100} 微截 + {211}/{111} —— 面距比 1:1.01:2.39:1.56
        id: "smorf-modified", zh: "四形聚晶（SMORF）", en: "Modified (SMORF)",
        forms: [
          { hkl: [1, 1, 0], k: 1, idx: "{110}", zh: "菱形十二面体", en: "Dodecahedron" },
          { hkl: [1, 0, 0], k: 0.716, idx: "{100}", zh: "立方体", en: "Cube" },
          { hkl: [2, 1, 1], k: 1.9, idx: "{211}", zh: "四角三八面体", en: "Trapezohedron" },
          { hkl: [1, 1, 1], k: 1.55, idx: "{111}", zh: "八面体", en: "Octahedron" },
        ],
      },
      {   // SMORF Garnet_01（{110}）：铁铝榴石的经典菱形十二面体
        id: "almandine", zh: "铁铝榴石型", en: "Almandine-type",
        color: "#6a1420",                              // 黑红：变种外形与其它榴石几乎一样，靠颜色区分
        forms: [{ hkl: [1, 1, 0], k: 1, idx: "{110}", zh: "菱形十二面体", en: "Dodecahedron" }],
      },
      {   // SMORF Garnet_02（{211}）：翠榴石（钙铁榴石变种）的招牌四角三八面体
        id: "demantoid", zh: "翠榴石型", en: "Demantoid-type",
        color: "#46a030",                              // 翠绿
        forms: [
          { hkl: [2, 1, 1], k: 1, idx: "{211}", zh: "四角三八面体", en: "Trapezohedron" },
          { hkl: [1, 1, 0], k: 0.72, idx: "{110}", zh: "菱形十二面体（微截）", en: "Dodecahedron" },
        ],
      },
      {   // SMORF Garnet_03（{110}+{211}）：锰铝榴石常见的两者聚形
        id: "spessartine", zh: "锰铝榴石型", en: "Spessartine-type",
        color: "#e39a22",                              // 橙黄
        forms: [
          { hkl: [1, 1, 0], k: 1, idx: "{110}", zh: "菱形十二面体", en: "Dodecahedron" },
          { hkl: [2, 1, 1], k: 1.7, idx: "{211}", zh: "四角三八面体", en: "Trapezohedron" },
          { hkl: [1, 0, 0], k: 0.85, idx: "{100}", zh: "立方体", en: "Cube" },
        ],
      },
      {
        id: "combined", zh: "两者聚形", en: "Dodecahedron + trapezohedron",
        forms: [
          { hkl: [1, 1, 0], k: 1, idx: "{110}", zh: "菱形十二面体", en: "Dodecahedron" },
          { hkl: [2, 1, 1], k: 1.7, idx: "{211}", zh: "四角三八面体", en: "Trapezohedron" },
        ],
      },
    ],
  },
  {
    id: "scheelite",
    photo: { "file": "scheelite.jpg", "caption": "橙色白钨矿与白云母，四川雪宝顶（Robert M. Lavinsky）", "credit": "Robert M. Lavinsky", "license": "CC BY-SA 3.0", "url": "https://commons.wikimedia.org/wiki/File:Scheelite-224167.jpg" },
  defColor: "#e0a23c",
  luster: "adamantine", transp: "clear", inclusion: "fracture",  // 金刚光泽-玻璃光泽（Mindat: Sub-adamantine, Vitreous）
    zh: "白钨矿", en: "Scheelite", formula: "CaWO₄",
    system: "tetragonal", pointGroup: "4/m",
    confidence: "high", source: "a = 5.2429、c = 11.3736 Å（Dana）",
    cell: { a: 5.2429, b: 5.2429, c: 11.3736, alpha: 90, beta: 90, gamma: 90 },
    cellText: "a = b = 5.2429 Å，c = 11.3736 Å，α = β = γ = 90°",
    colors: [
      { zh: "白", en: "White", hex: "#ece7da" },
      { zh: "橙黄", en: "Orange", hex: "#e0a23c" },
    ],
    about: {
      zh: "紫外灯下一片明亮的蓝白色荧光——这是它在野外最好用的身份证。本身是重要的钨矿石，一块带完整四方双锥的标本比矿石值钱得多。",
      where: "中国江西（南岭一带，世界级钨矿区）、四川；国外奥地利、美国加州。",
      hard: "4.5–5（小刀能划动，但晶体往往一按就裂）",
      spot: "四方双锥、金刚光泽、荧光；掂着有点沉（含钨）。",
    },
    intro: {
      zh: "四方双锥 {101} 一个单形就自成闭合晶形——反例教学：单形不必是开形。",
      en: "The tetragonal bipyramid {101} closes on its own: proof that a single form need not be open.",
    },
    habits: [
      { id: "bipyramid", zh: "四方双锥", en: "Tetragonal bipyramid", forms: [{ hkl: [1, 0, 1], k: 1, idx: "{101}", zh: "四方双锥", en: "Bipyramid" }] },
      {   // 经典白钨矿聚形：{101} 双锥为主，{112} 偏方面截棱（SMORF 白钨矿晶体多为 {101}+{112} 组合）
        id: "modified", zh: "双锥 + 截棱", en: "Bipyramid modified",
        forms: [
          { hkl: [1, 0, 1], k: 1, idx: "{101}", zh: "四方双锥", en: "Bipyramid" },
          { hkl: [1, 1, 2], k: 1.5, idx: "{112}", zh: "斜方偏方面（截棱）", en: "Trapezohedron" },
        ],
      },
    ],
  },
  {
    id: "beryl",
    photo: { "file": "beryl.jpg", "caption": "浅蓝绿柱石晶体与白云母（Carles Millan）", "credit": "Carles Millan", "license": "CC BY 3.0", "url": "https://commons.wikimedia.org/wiki/File:8216M-beryl1.png" },
  defColor: "#3fc0ba",
  luster: "glass", transp: "clear", inclusion: "fluid",      // 玻璃光泽；宝石级（海蓝宝/祖母绿）透明
    zh: "绿柱石", en: "Beryl", formula: "Be₃Al₂Si₆O₁₈",
    system: "hexagonal", pointGroup: "6/mmm",
    confidence: "high", source: "a = 9.215、c = 9.192 Å（Dana）",
    cell: { a: 9.215, b: 9.215, c: 9.192, alpha: 90, beta: 90, gamma: 120 },
    cellText: "a = b = 9.215 Å，c = 9.192 Å，γ = 120°",
    colors: [
      { zh: "蓝绿（克什米尔）", en: "Kashmir teal", hex: "#3fc0ba" },
      { zh: "海蓝", en: "Aquamarine", hex: "#5cb3d6" },
      { zh: "祖母绿", en: "Emerald",  hex: "#1e9b62" },
      { zh: "粉红", en: "Morganite", hex: "#e790b3" },
    ],
    intro: {
      zh: "六方柱 {10-10} 加底面 {0001}：柱是开形，必须靠底面才闭合成晶体——「开形必须组合」的活教材。",
      en: "Hexagonal prism {10-10} plus basal pinacoid {0001}: the prism is open and only closes with the pinacoid — the classic lesson that open forms must be combined.",
    },
    about: {
      zh: "绿柱石这一大家族的名字来自颜色：海蓝宝是它，祖母绿也是它。六方柱长得又长又直，端头一个平底——这就是「开形必须靠别的面来合」的最好例子。",
      where: "哥伦比亚 Muzo（祖母绿）、巴西、巴基斯坦；国内新疆阿勒泰出过很大的海蓝宝。",
      hard: "7.5–8（比石英硬一点，但性脆，别磕）",
      spot: "六方柱 + 玻璃光泽 + 断口上的树脂感；祖母绿的绿是认不出来的那种绿。",
    },
    habits: [
      {
        id: "prismatic-long", zh: "长柱状", en: "Long prismatic",
        forms: [
          { hkl: [1, 0, 0], k: 0.45, idx: "{10-10}", zh: "六方柱", en: "Prism" },
          { hkl: [0, 0, 1], k: 1, idx: "{0001}", zh: "底面", en: "Basal pinacoid" },
        ],
      },
      {   // SMORF Beryl_024（Mursinka, Ural）实测：m 柱 + a 柱窄条 + 平底，纵横比 2.17
        id: "prismatic", zh: "柱状", en: "Prismatic",
        forms: [
          { hkl: [1, 0, 0], k: 1, idx: "{10-10}", zh: "六方柱", en: "Prism" },
          { hkl: [1, 1, 0], k: 1.87, idx: "{11-20}", zh: "六方柱（窄条）", en: "Prism" },
          { hkl: [0, 0, 1], k: 1.88, idx: "{0001}", zh: "底面", en: "Basal pinacoid" },
        ],
      },
      {   // SMORF Beryl_098（Hidden & Washington，北卡 Hiddenite 祖母绿实体）实测：
        //     {0001} k=1.17 / {10-10} 0.565 / {11-20} 0.936 / {11-21} 1.94 —— 纵横比 2.4 长柱
        id: "emerald", zh: "祖母绿型", en: "Emerald-type",
        color: "#1e9b62",                              // 祖母绿的绿
        note: "k 面距语义：k 小 = 面距近 = 面大。{11-21} 二阶锥是祖母绿特征端面（一端平底、一端锥顶）。",
        forms: [
          { hkl: [1, 0, 0], k: 1, idx: "{10-10}", zh: "六方柱 m", en: "Prism" },
          { hkl: [1, 1, 0], k: 1.66, idx: "{11-20}", zh: "六方柱 a（窄条）", en: "Prism" },
          { hkl: [0, 0, 1], k: 2.07, idx: "{0001}", zh: "底面", en: "Basal pinacoid" },
          { hkl: [1, 1, 1], k: 3.43, idx: "{11-21}", zh: "二阶锥面", en: "2nd-order pyramid" },
        ],
      },
      {   // SMORF Beryl_023（Ural）：m 柱为主 + 平坦底面——海蓝宝石常见习性
        id: "aquamarine", zh: "海蓝宝石型", en: "Aquamarine-type",
        color: "#5cb3d6",                              // 海蓝
        forms: [
          { hkl: [1, 0, 0], k: 0.45, idx: "{10-10}", zh: "六方柱 m", en: "Prism" },
          { hkl: [1, 1, 0], k: 0.55, idx: "{11-20}", zh: "六方柱 a（窄条）", en: "Prism" },
          { hkl: [0, 0, 1], k: 1.55, idx: "{0001}", zh: "底面", en: "Pinacoid" },
        ],
      },
      {   // 克什米尔之王（King of Kashmir，HMNS.GMR.7000 / Fine Minerals 18464）的晶形：
        // 粗壮六方柱 m 占主导、a 柱只切出窄倒角、平底 {0001}——粗壮柱状，长径比约 3.0（实测 fm01 多根柱体：宽约 1/3 高）
        id: "stout", zh: "粗柱状（克什米尔型）", en: "Stout prismatic (Kashmir-type)",
        note: "k 面距语义：k 小 = 面距近 = 面大（六方晶系 |G(110)|=2|G(100)|，a 柱 k 须取 m 的 1.87 倍才成窄倒角）。粗壮六方柱 {10-10} 占绝对主导（面积约 68%），{11-20} 只在棱角切出窄倒角（约 19%），{0001} 是平齐的底面端头（约 14%）——克什米尔之王（King of Kashmir）海蓝宝石的典型晶形：柱身粗壮（长径比约 3.0）、端面平底常带生长台阶、柱面有纵向生长纹。比例按 Fine Minerals 官方图 fm01 多根柱体的实测均值取定。",
        forms: [
          { hkl: [1, 0, 0], k: 0.62, idx: "{10-10}", zh: "六方柱 m（主板面）", en: "Prism" },
          { hkl: [1, 1, 0], k: 1.165, idx: "{11-20}", zh: "六方柱 a（窄倒角）", en: "Prism" },
          { hkl: [0, 0, 1], k: 1.74, idx: "{0001}", zh: "底面（平底端面）", en: "Basal pinacoid" },
        ],
      },
      {   // SMORF Beryl_MH217（Pingwu, China——摩根石产地）：Tabular {001} 板状
        id: "morganite", zh: "摩根石型（板状）", en: "Morganite-type (tabular)",
        color: "#e790b3",                              // 摩根石的粉
        note: "c 轴最短：{0001} 底面是绝对主面（k=0.08，面距只有晶宽的 8%），晶体压成六边形薄片；{10-11} 锥面作 45° 边坡收边。比例取自 SMORF Beryl_MH217（中国平武「Tabular {001}」实体：{0001} 面距 0.079 实测）。注意 k 是面距——k 小 = 面距近 = 面大。",
        forms: [
          { hkl: [0, 0, 1], k: 0.08, idx: "{0001}", zh: "底面（主板面）", en: "Pinacoid" },
          { hkl: [1, 0, 0], k: 1.02, idx: "{10-10}", zh: "六方柱", en: "Prism" },
          { hkl: [1, 0, 1], k: 1.05, idx: "{10-11}", zh: "边坡锥面", en: "Edge pyramid" },
        ],
      },
    ],
    localities: [
      {
        id: "kashmir",
        photo: { "file": "spec_beryl_kashmir.jpg", "caption": "海蓝宝石晶簇，巴基斯坦 Shigar Valley（伦敦自然史博物馆藏，Daderot 摄）", "credit": "Daderot", "license": "CC0", "url": "https://commons.wikimedia.org/wiki/File:Beryl,_variety_aquamarine,_Shigar_Valley,_Northern_Areas,_Pakistan_-_Natural_History_Museum,_London_-_DSC05310.jpg" },
        zh: "巴基斯坦 · 斯卡都（克什米尔）", en: "Skardu, Gilgit-Baltistan, Pakistan",
        title: "克什米尔之王",                     // 标本名（标本页与分享卡的主角）
        style: "crown", styleZh: "冠式丛生",
        habitId: "stout",
        setup: {
          // 克什米尔之王（King of Kashmir / Ann Hamman Aquamarine，HMNS.GMR.7000）：45 × 80 × 55 cm，白色钠长石母岩浅碗 + 44 根海蓝宝冠式丛生 + 11 根烟晶/石英 + 28 块钠长石白块/碗沿碎块 + 9 片正长石莲座薄板
          base: "matrix", bg: "black", zoom: 0.60, sizeCM: 80,   // 黑底标本照；sizeCM 取标本宽度 80 cm；椭圆浅碗宽 6.7u ≈ 6.7×12.3 cm
          restPose: false,                              // 晶簇围绕主晶直立丛生
          transp: "transl",                             // 半透明：浓蓝绿体色在黑场上"发光"
          color: "#0e94b4",                             // 实拍取样：暗面 #006378、中间 #0093ab、亮面 #38b2ca 的浓蓝绿（偏 cyan-blue）
          ambK: 1.25,                                   // 环境抬亮：黑场上柱体像从内部透出蓝绿
          matrixCol: [1.78, 1.75, 1.66],                // 白色钠长石-云母母岩浅碗（黑场上读作"被照亮的白"）
          sink: 0.10,                                   // 附加晶体底端埋进母岩（×scale）：不露下端晶头
          mound: { R: 3.3, H: 0.54, K: 0.58, SINK: 0.72, ex: 1, ey: 0.5, bowl: { floor: 0.55, inU: 0.48, rimU: 0.9, wallPow: 1.4, hi: 1.1 } },   // 椭圆浅碗：平底（floor）+ 内坡（inU→rimU）+ 圆环碗沿 + 外壁陡落；ey 0.50 压扁成 6.9×3.5 的椭圆
          extras: [
            // 共 91 颗 + 主晶 = 92：按 Fine Minerals 官方图 fm01（2000×2000）逐晶体像素测量摆位，深度层次取自 vram 高机位与慕尼黑展图 fig08
            // 所有实例两两 SAT 正间隙（最小 0.025 模型单位），互不穿插；yaw 正 = 顶端向右倾、pitch 正 = 向前倾
            // ── 海蓝宝 · 左侧高柱组（L1 大柱 / L2 左后 / L3 窄柱 / L4 斜倾大柱 / L5 前左矮粗柱） ──
            { mineralId: "beryl", habitId: "stout", pos: [-2.100, 0.180, 0], scale: 0.90, yaw: -3.0, pitch: -2.0, spin: 12, color: "#1798bd", alpha: 0.86 },
            { mineralId: "beryl", habitId: "aquamarine", pos: [-2.540, 0.720, 0], scale: 0.64, yaw: -7.0, pitch: -3.0, spin: 20, color: "#2aa7c4", alpha: 0.82 },
            { mineralId: "beryl", habitId: "aquamarine", pos: [-1.750, -0.300, 0], scale: 0.52, yaw: 2.0, pitch: 4.0, spin: 35, color: "#3db3cc", alpha: 0.82 },
            { mineralId: "beryl", habitId: "stout", pos: [-0.696, 0.296, 0], scale: 0.72, yaw: 20.0, pitch: -4.0, spin: 8, color: "#1a9ec2", alpha: 0.84 },
            { mineralId: "beryl", habitId: "stout", pos: [-1.344, -0.666, 0], scale: 0.55, yaw: 4.0, pitch: 8.0, spin: 40, color: "#63c4d8", alpha: 0.8 },
            // ── 海蓝宝 · 中部与右侧高柱组（M3 小柱 / C1 大高柱 / C2 右后高柱 + 肩柱 / C3 右缘外倾粗柱） ──
            { mineralId: "beryl", habitId: "aquamarine", pos: [0.405, 0.281, 0], scale: 0.58, yaw: 5.0, pitch: 0.0, spin: 18, color: "#259fc1", alpha: 0.84 },
            { mineralId: "beryl", habitId: "stout", pos: [0.869, 0.334, 0], scale: 0.90, yaw: 2.0, pitch: -2.0, spin: 28, color: "#1495ba", alpha: 0.86 },
            { mineralId: "beryl", habitId: "stout", pos: [1.780, 0.606, 0], scale: 0.84, yaw: 12.0, pitch: -2.0, spin: 5, color: "#1b9fc4", alpha: 0.85 },
            { mineralId: "beryl", habitId: "aquamarine", pos: [1.262, 0.606, 0], scale: 0.70, yaw: 9.0, pitch: 2.0, spin: 42, color: "#33aac8", alpha: 0.82 },
            { mineralId: "beryl", habitId: "stout", pos: [2.256, -0.086, 0], scale: 0.68, yaw: 38.0, pitch: 4.0, spin: 24, color: "#22a3c6", alpha: 0.82 },
            // ── 海蓝宝 · 右前矮柱与斜块簇 ──
            { mineralId: "beryl", habitId: "aquamarine", pos: [0.760, -0.307, 0], scale: 0.74, yaw: 10.0, pitch: 6.0, spin: 15, color: "#239fc4", alpha: 0.8 },
            { mineralId: "beryl", habitId: "stout", pos: [1.005, -0.750, 0], scale: 0.64, yaw: 22.0, pitch: 12.0, spin: 50, color: "#2ba9c8", alpha: 0.82 },
            { mineralId: "beryl", habitId: "stout", pos: [1.343, -0.993, 0], scale: 0.42, yaw: 16.0, pitch: 8.0, spin: 30, color: "#44b6cf", alpha: 0.8 },
            { mineralId: "beryl", habitId: "aquamarine", pos: [1.703, -0.531, 0], scale: 0.64, yaw: 15.0, pitch: 4.0, spin: 60, color: "#55bfd5", alpha: 0.82 },
            { mineralId: "beryl", habitId: "stout", pos: [0.429, -0.584, 0], scale: 0.66, yaw: 8.0, pitch: 10.0, spin: 8, color: "#1f9fc2", alpha: 0.82 },
            { mineralId: "beryl", habitId: "stout", pos: [2.111, -0.477, 0], scale: 0.40, yaw: 25.0, pitch: 10.0, spin: 10, color: "#3bb0cc", alpha: 0.84 },
            { mineralId: "beryl", habitId: "aquamarine", pos: [2.001, -0.714, 0], scale: 0.46, yaw: 30.0, pitch: 14.0, spin: 25, color: "#58c0d6", alpha: 0.8 },
            { mineralId: "beryl", habitId: "prismatic", pos: [1.907, -1.197, 0], scale: 0.26, yaw: -10.0, pitch: 25.0, spin: 30, color: "#68c6d8", alpha: 0.8 },
            { mineralId: "beryl", habitId: "stout", pos: [2.365, -1.079, 0], scale: 0.32, yaw: 42.0, pitch: 6.0, spin: 15, color: "#2ba7c7", alpha: 0.82 },
            { mineralId: "beryl", habitId: "aquamarine", pos: [1.640, -1.375, 0], scale: 0.42, yaw: 14.0, pitch: 16.0, spin: 40, color: "#49b8d0", alpha: 0.8 },
            // ── 海蓝宝 · 后排与缝隙补位小柱 ──
            { mineralId: "beryl", habitId: "aquamarine", pos: [-0.979, 0.621, 0], scale: 0.44, yaw: -8.0, pitch: -4.0, spin: 12, color: "#1c97b8", alpha: 0.85 },
            { mineralId: "beryl", habitId: "aquamarine", pos: [0.637, 0.661, 0], scale: 0.40, yaw: 6.0, pitch: -4.0, spin: 30, color: "#2aa4c4", alpha: 0.84 },
            { mineralId: "beryl", habitId: "aquamarine", pos: [1.204, 0.933, 0], scale: 0.48, yaw: -4.0, pitch: -2.0, spin: 44, color: "#37adc9", alpha: 0.83 },
            { mineralId: "beryl", habitId: "aquamarine", pos: [-0.738, -0.255, 0], scale: 0.36, yaw: 12.0, pitch: 6.0, spin: 50, color: "#4cb9d1", alpha: 0.82 },
            { mineralId: "beryl", habitId: "stout", pos: [0.549, 1.287, 0], scale: 0.40, yaw: -6.0, pitch: -6.0, spin: 20, color: "#1d99bb", alpha: 0.84 },
            { mineralId: "beryl", habitId: "stout", pos: [-0.570, -0.580, 0], scale: 0.66, yaw: -4.0, pitch: 4.0, spin: 22, color: "#1b9cc0", alpha: 0.82 },
            { mineralId: "beryl", habitId: "stout", pos: [0.131, 0.562, 0], scale: 0.56, yaw: 2.0, pitch: -4.0, spin: 36, color: "#1e9fc2", alpha: 0.84 },
            { mineralId: "beryl", habitId: "aquamarine", pos: [0.557, -0.010, 0], scale: 0.64, yaw: 6.0, pitch: 2.0, spin: 10, color: "#28a4c4", alpha: 0.83 },
            { mineralId: "beryl", habitId: "stout", pos: [1.083, -0.223, 0], scale: 0.56, yaw: 8.0, pitch: 6.0, spin: 48, color: "#3bb1cc", alpha: 0.82 },
            { mineralId: "beryl", habitId: "aquamarine", pos: [-1.550, 0.380, 0], scale: 0.52, yaw: -6.0, pitch: 0.0, spin: 30, color: "#1b9cbe", alpha: 0.84 },
            { mineralId: "beryl", habitId: "aquamarine", pos: [-1.910, 0.920, 0], scale: 0.48, yaw: -10.0, pitch: -4.0, spin: 40, color: "#24a2c2", alpha: 0.84 },
            { mineralId: "beryl", habitId: "aquamarine", pos: [1.347, 0.305, 0], scale: 0.50, yaw: 4.0, pitch: 2.0, spin: 18, color: "#2da8c7", alpha: 0.83 },
            { mineralId: "beryl", habitId: "stout", pos: [-0.400, -0.933, 0], scale: 0.38, yaw: 0.0, pitch: 8.0, spin: 20, color: "#45b6cf", alpha: 0.82 },
            { mineralId: "beryl", habitId: "aquamarine", pos: [-0.236, 0.882, 0], scale: 0.46, yaw: -2.0, pitch: -2.0, spin: 52, color: "#219ebf", alpha: 0.84 },
            { mineralId: "beryl", habitId: "aquamarine", pos: [-1.810, 0.550, 0], scale: 0.44, yaw: -8.0, pitch: 0.0, spin: 14, color: "#2ba6c5", alpha: 0.83 },
            // ── 海蓝宝 · 左前碗沿淡蓝绿粗晶块群（低矮、大倾角、磨砂感） ──
            { mineralId: "beryl", habitId: "prismatic", pos: [-2.460, -0.673, 0], scale: 0.26, yaw: -55.0, pitch: -10.0, spin: 20, color: "#8dc4c2", alpha: 0.9 },
            { mineralId: "beryl", habitId: "prismatic", pos: [-2.740, -0.380, 0], scale: 0.23, yaw: -72.0, pitch: -4.0, spin: 40, color: "#7ab3b4", alpha: 0.92 },
            { mineralId: "beryl", habitId: "prismatic", pos: [-2.187, -1.086, 0], scale: 0.23, yaw: -38.0, pitch: 12.0, spin: 0, color: "#9ccbc8", alpha: 0.9 },
            { mineralId: "beryl", habitId: "prismatic", pos: [-2.519, -0.988, 0], scale: 0.26, yaw: -28.0, pitch: 24.0, spin: 15, color: "#86bcbc", alpha: 0.9 },
            { mineralId: "beryl", habitId: "stout", pos: [-1.686, -1.074, 0], scale: 0.40, yaw: -24.0, pitch: 28.0, spin: 30, color: "#9fd0cd", alpha: 0.86 },
            { mineralId: "beryl", habitId: "prismatic", pos: [-2.043, -0.837, 0], scale: 0.24, yaw: -18.0, pitch: 16.0, spin: 50, color: "#aed8d5", alpha: 0.86 },
            { mineralId: "beryl", habitId: "prismatic", pos: [-1.868, -1.196, 0], scale: 0.22, yaw: -15.0, pitch: 20.0, spin: 10, color: "#93c6c4", alpha: 0.88 },
            { mineralId: "beryl", habitId: "prismatic", pos: [-2.760, -0.727, 0], scale: 0.22, yaw: -30.0, pitch: 18.0, spin: 60, color: "#a2cecb", alpha: 0.86 },
            // ── 烟晶 / 石英（后排烟晶 S1/S2/S3、左后棕烟晶 + 灰白石英、前中直立石英尖与细针） ──
            { mineralId: "quartz", habitId: "prismatic-long", pos: [-0.387, 1.388, 0], scale: 0.80, yaw: -4.0, pitch: -4.0, spin: 15, color: "#b7ab9d", alpha: 0.78 },
            { mineralId: "quartz", habitId: "prismatic-long", pos: [0.100, 1.081, 0], scale: 0.62, yaw: 4.0, pitch: -6.0, spin: 45, color: "#cfc2ab", alpha: 0.76 },
            { mineralId: "quartz", habitId: "prismatic-long", pos: [0.680, 0.948, 0], scale: 0.50, yaw: 10.0, pitch: -2.0, spin: 12, color: "#d9cdb6", alpha: 0.74 },
            { mineralId: "quartz", habitId: "prismatic-long", pos: [2.084, 1.215, 0], scale: 0.98, yaw: -7.0, pitch: -6.0, spin: 24, color: "#c4b6a5", alpha: 0.8 },
            { mineralId: "quartz", habitId: "prismatic-long", pos: [-1.570, 1.180, 0], scale: 0.42, yaw: -6.0, pitch: -4.0, spin: 25, color: "#9a8572", alpha: 0.78 },
            { mineralId: "quartz", habitId: "prismatic-long", pos: [-1.258, 1.017, 0], scale: 0.44, yaw: -12.0, pitch: 0.0, spin: 50, color: "#d4d3cc", alpha: 0.72 },
            { mineralId: "quartz", habitId: "slender", pos: [-0.730, -1.380, 0], scale: 0.44, yaw: 0.0, pitch: 16.0, spin: 20, color: "#cfc9bf", alpha: 0.7 },
            { mineralId: "quartz", habitId: "slender", pos: [-0.551, -1.501, 0], scale: 0.30, yaw: 4.0, pitch: 22.0, spin: 40, color: "#d9d2c8", alpha: 0.68 },
            { mineralId: "quartz", habitId: "slender", pos: [-0.505, -1.178, 0], scale: 0.34, yaw: -2.0, pitch: 10.0, spin: 10, color: "#bfd0d6", alpha: 0.72 },
            { mineralId: "quartz", habitId: "slender", pos: [0.051, -0.691, 0], scale: 0.32, yaw: 3.0, pitch: 6.0, spin: 12, color: "#d6e0e1", alpha: 0.66 },
            { mineralId: "quartz", habitId: "slender", pos: [0.021, -0.531, 0], scale: 0.28, yaw: -4.0, pitch: 4.0, spin: 33, color: "#cdd9db", alpha: 0.66 },
            // ── 钠长石白色晶块 / 碗沿碎块 / 淡绿云母片 / 右缘白岩块 ──
            { mineralId: "albite", habitId: "tabular", pos: [-1.269, -0.042, 0], scale: 0.22, yaw: -20.0, pitch: 55.0, spin: 20, color: "#ecebe4", alpha: 0.95 },
            { mineralId: "albite", habitId: "tabular", pos: [-1.190, -1.280, 0], scale: 0.26, yaw: 8.0, pitch: 32.0, spin: 35, color: "#e9e6de", alpha: 0.97 },
            { mineralId: "albite", habitId: "tabular", pos: [-1.533, -1.405, 0], scale: 0.17, yaw: -15.0, pitch: 30.0, spin: 10, color: "#ecebe4", alpha: 0.96 },
            { mineralId: "albite", habitId: "tabular", pos: [-0.740, -1.520, 0], scale: 0.14, yaw: 20.0, pitch: 34.0, spin: 50, color: "#e4e1d8", alpha: 0.95 },
            { mineralId: "albite", habitId: "tabular", pos: [-2.076, -1.218, 0], scale: 0.16, yaw: -25.0, pitch: 26.0, spin: 15, color: "#e3d3c9", alpha: 0.95 },
            { mineralId: "albite", habitId: "tabular", pos: [-1.147, 0.704, 0], scale: 0.18, yaw: 15.0, pitch: -5.0, spin: 30, color: "#d6d4b6", alpha: 0.93 },
            { mineralId: "albite", habitId: "tabular", pos: [3.108, -0.215, 0], scale: 0.24, yaw: 20.0, pitch: 44.0, spin: 10, color: "#e8e7e0", alpha: 0.96 },
            { mineralId: "albite", habitId: "tabular", pos: [3.137, 0.320, 0], scale: 0.27, yaw: 15.0, pitch: 36.0, spin: 40, color: "#dedcd4", alpha: 0.96 },
            { mineralId: "albite", habitId: "tabular", pos: [2.942, -0.623, 0], scale: 0.19, yaw: 30.0, pitch: 48.0, spin: 20, color: "#e4e2da", alpha: 0.95 },
            { mineralId: "albite", habitId: "tabular", pos: [2.810, 0.080, 0], scale: 0.15, yaw: 10.0, pitch: 52.0, spin: 50, color: "#c5c296", alpha: 0.92 },
            { mineralId: "albite", habitId: "tabular", pos: [0.377, 0.752, 0], scale: 0.14, yaw: -10.0, pitch: -10.0, spin: 25, color: "#b3b078", alpha: 0.9 },
            { mineralId: "albite", habitId: "tabular", pos: [0.674, -1.540, 0], scale: 0.24, yaw: 14.0, pitch: 34.0, spin: 15, color: "#eae6da", alpha: 0.96 },
            { mineralId: "albite", habitId: "tabular", pos: [1.058, -1.511, 0], scale: 0.28, yaw: -8.0, pitch: 30.0, spin: 35, color: "#eceae2", alpha: 0.96 },
            { mineralId: "albite", habitId: "tabular", pos: [1.290, -1.389, 0], scale: 0.26, yaw: 22.0, pitch: 36.0, spin: 50, color: "#e6ddc6", alpha: 0.95 },
            { mineralId: "albite", habitId: "tabular", pos: [1.663, -0.940, 0], scale: 0.22, yaw: -16.0, pitch: 32.0, spin: 20, color: "#e8dfc9", alpha: 0.95 },
            { mineralId: "albite", habitId: "tabular", pos: [-0.369, -1.340, 0], scale: 0.15, yaw: -12.0, pitch: 44.0, spin: 30, color: "#e7e5dd", alpha: 0.95 },
            { mineralId: "albite", habitId: "tabular", pos: [2.017, -0.934, 0], scale: 0.15, yaw: 20.0, pitch: 22.0, spin: 15, color: "#e8d9ac", alpha: 0.94 },
            { mineralId: "albite", habitId: "tabular", pos: [2.459, -0.921, 0], scale: 0.14, yaw: -18.0, pitch: 26.0, spin: 40, color: "#decda4", alpha: 0.94 },
            { mineralId: "albite", habitId: "tabular", pos: [2.278, -0.670, 0], scale: 0.13, yaw: 5.0, pitch: -8.0, spin: 60, color: "#efe2c4", alpha: 0.94 },
            // ── 前中奶油色正长石莲座（放射薄板 + 奶油色小块） ──
            { mineralId: "albite", habitId: "tabular", pos: [-0.206, -1.572, 0], scale: 0.19, yaw: 15.0, pitch: 26.0, spin: 12, color: "#e7d9bd", alpha: 0.95 },
            { mineralId: "albite", habitId: "tabular", pos: [0.103, -1.592, 0], scale: 0.21, yaw: -10.0, pitch: 24.0, spin: 35, color: "#dfcfae", alpha: 0.95 },
            { mineralId: "albite", habitId: "tabular", pos: [0.387, -1.589, 0], scale: 0.20, yaw: 22.0, pitch: 18.0, spin: 55, color: "#ece0c8", alpha: 0.95 },
            { mineralId: "albite", habitId: "tabular", pos: [0.832, -1.207, 0], scale: 0.17, yaw: -15.0, pitch: 28.0, spin: 20, color: "#d9c6a2", alpha: 0.95 },
            { mineralId: "albite", habitId: "tabular", pos: [0.187, -0.883, 0], scale: 0.17, yaw: 8.0, pitch: 34.0, spin: 40, color: "#e4d5b6", alpha: 0.95 },
            { mineralId: "albite", habitId: "tabular", pos: [0.226, -1.255, 0], scale: 0.19, yaw: -12.0, pitch: 22.0, spin: 10, color: "#e8dcc2", alpha: 0.95 },
            { mineralId: "albite", habitId: "tabular", pos: [0.511, -0.907, 0], scale: 0.16, yaw: 20.0, pitch: 30.0, spin: 60, color: "#e1cfa7", alpha: 0.95 },
            { mineralId: "albite", habitId: "tabular", pos: [0.716, -1.039, 0], scale: 0.14, yaw: -8.0, pitch: 32.0, spin: 25, color: "#ecd9b0", alpha: 0.95 },
            { mineralId: "albite", habitId: "tabular", pos: [-0.145, -1.072, 0], scale: 0.23, yaw: 5.0, pitch: 30.0, spin: 15, color: "#ebe5d6", alpha: 0.95 },
            { mineralId: "orthoclase", habitId: "tabular", pos: [-0.134, -1.440, 0], scale: 0.21, yaw: -32.0, pitch: 48.0, spin: 0, color: "#e6d7b8", alpha: 0.94 },
            { mineralId: "orthoclase", habitId: "tabular", pos: [0.048, -1.510, 0], scale: 0.23, yaw: 8.0, pitch: 58.0, spin: 20, color: "#efe3ca", alpha: 0.94 },
            { mineralId: "orthoclase", habitId: "tabular", pos: [0.365, -1.505, 0], scale: 0.22, yaw: 28.0, pitch: 52.0, spin: 60, color: "#ddc9a4", alpha: 0.94 },
            { mineralId: "orthoclase", habitId: "tabular", pos: [0.527, -1.336, 0], scale: 0.19, yaw: 48.0, pitch: 56.0, spin: 15, color: "#e2d0ae", alpha: 0.94 },
            { mineralId: "orthoclase", habitId: "tabular", pos: [-0.109, -0.944, 0], scale: 0.18, yaw: -18.0, pitch: 40.0, spin: 40, color: "#e9dcc0", alpha: 0.94 },
            { mineralId: "orthoclase", habitId: "tabular", pos: [0.263, -1.141, 0], scale: 0.19, yaw: 16.0, pitch: 68.0, spin: 30, color: "#e4d3b2", alpha: 0.94 },
            { mineralId: "orthoclase", habitId: "tabular", pos: [0.499, -1.470, 0], scale: 0.17, yaw: 36.0, pitch: 46.0, spin: 50, color: "#efe0c6", alpha: 0.94 },
            { mineralId: "orthoclase", habitId: "tabular", pos: [0.099, -1.600, 0], scale: 0.20, yaw: -8.0, pitch: 54.0, spin: 10, color: "#e8d8b6", alpha: 0.94 },
            { mineralId: "orthoclase", habitId: "tabular", pos: [0.534, -1.201, 0], scale: 0.18, yaw: 14.0, pitch: 42.0, spin: 5, color: "#e5d4b4", alpha: 0.94 },
          ],
        },
        text: {
          zh: "传奇海蓝宝石标本「克什米尔之王」（King of Kashmir，休斯顿自然科学博物馆藏，Ann Hamman Aquamarine）：30 余根粗壮六方柱海蓝宝石从白色钠长石-云母母岩的浅碗里呈冠式丛生——后排高柱直冲到 28 厘米主晶的高度，前排矮柱与块柱向外倾伏；柱面有纵向生长纹，端头是平底 {0001} 端面并常带生长台阶。后排几根烟晶石英带锥头探出，前中一簇奶油色长石花簇与碗沿淡绿云母片相呼应。颜色是罕见的浓蓝绿，七成以上晶体通透，九成以上未经修复。产自巴基斯坦北部 Gilgit-Baltistan 斯卡都地区的 Shigar Valley / Braldu Valley Nyet-Bruk（Goan）花岗伟晶岩晶洞。",
          en: "The legendary “King of Kashmir” aquamarine (Ann Hamman Aquamarine, HMNS.GMR.7000): more than thirty stout hexagonal prisms of aquamarine rise in a crown-like cluster from a white albite-mica bowl — tall pillars at the back reaching the height of the 28 cm main crystal, short blocky and outward-leaning prisms at the front. Prism faces carry vertical growth striations, and the terminations are flat, stepped {0001} pinacoids. Smoky quartz points with pyramid tips peek out behind, with a cream feldspar rosette in the centre-front and pale green mica flakes along the rim. The colour is a rare saturated blue-green, over 70% of the crystals are gem-clear, and more than 90% of the specimen is unrepaired. From granite pegmatite pockets at Nyet-Bruk (Goan), Braldu Valley / Shigar Valley, Skardu, Gilgit-Baltistan, Pakistan.",
        },
        features: ["冠式丛生", "粗壮六方柱 · 平底端面", "浓蓝绿", "白色母岩浅碗 + 烟晶"],
        source: "Fine Minerals International 18464（King of Kashmir）官方图版；休斯顿自然科学博物馆 HMNS.GMR.7000；Mindat Shigar / Braldu Valley",
        confidence: "high", checked: "2026-12",
      },
    ],
  },
  {
    id: "quartz",
    photo: { "file": "quartz.jpg", "caption": "水晶晶簇，巴西米纳斯吉拉斯（Didier Descouens）", "credit": "Didier Descouens", "license": "CC BY-SA 4.0", "url": "https://commons.wikimedia.org/wiki/File:Quartz_Br%C3%A9sil.jpg" },
  defColor: "#8b5cb0",
  luster: "glass", transp: "transl", inclusion: "rutile",    // 玻璃光泽；紫水晶常见半透明（无色水晶才全透明）
    zh: "石英", en: "Quartz", formula: "SiO₂",
    system: "trigonal", pointGroup: "32",
    confidence: "high", source: "a = 4.9134、c = 5.4052 Å（Dana）",
    cell: { a: 4.9134, b: 4.9134, c: 5.4052, alpha: 90, beta: 90, gamma: 120 },
    cellText: "a = b = 4.9134 Å，c = 5.4052 Å，γ = 120°",
    colors: [
      { zh: "无色", en: "Rock crystal", hex: "#e6eef6" },
      { zh: "紫水晶", en: "Amethyst", hex: "#8b5cb0" },
      { zh: "黄水晶", en: "Citrine", hex: "#d9a441" },
      { zh: "烟晶", en: "Smoky", hex: "#6b5a52" },
      { zh: "绿泥石包裹", en: "Chlorite included", hex: "#bfd8c8" },
      { zh: "芒果", en: "Mango", hex: "#f0b445", mango: true },
    ],
    intro: {
      zh: "点群 32 没有对称中心也没有镜面，所以 r {10-11} 与 z {01-11} 是两个不同单形，在锥面上交替出现——r 面通常比 z 面大（z 面长得快反而缩小），锥面呈三方外观。石英最常见的是 r+m+z 聚形；三方双锥 s {11-21} 与三方偏方面体 x {51-61} 虽常出现，却通常只是小面：s 夹在 r 与 z 之间，x 落在 r 面的左下或右下角（右形 {51-61}，左形 {61-51}），是判断左右形的标志。道芬律双晶会把 r/z 交替抹平，变成六个等大锥面的伪六方外观。日本律双晶的两个 c 轴夹角 84°33′。",
      en: "Point group 32 has neither a centre nor a mirror plane, so r {10-11} and z {01-11} are two distinct forms alternating along c. The commonest combination is r+m+z; the trigonal bipyramid s {11-21} and trigonal trapezohedron x {51-61} are frequent but typically small faces — s lies between r and z, x sits at the lower left/right corner of r and reveals handedness. Japan-law twins meet at 84°33′ between the c axes.",
    },
    about: {
      zh: "地壳里第二多的矿物，长成一根六方柱、两头收尖——也就是「水晶」这个名字的来源。紫水晶的紫色是铁杂质加天然辐照做出来的，加热到两三百度就褪色成黄水晶。",
      where: "巴西米纳斯吉拉斯（紫水晶大晶体）、马达加斯加；国内江苏东海、云南、新疆都有水晶矿。",
      hard: "7（莫氏硬度的标尺就是它，小刀划不动）",
      spot: "六方柱 + 玻璃光泽 + 贝壳状断口；紫水晶颜色不均匀，常见深浅相间的色带。",
    },
    habits: [
      {
        id: "prismatic-long", zh: "长柱状", en: "Long prismatic",
        note: "石英最常见的完整聚形 r+m+z+s+x（Mindat min-3337 Fig.4）：m 六方柱 + r/z 菱面体收尖，s、x 各自作为小面修在棱角上——s 夹在 r 与 z 之间，x 落在 r 面的角上。",
        forms: [
          { hkl: [1, 0, 0], k: 0.34, idx: "{10-10}", zh: "六方柱", en: "Prism" },
          { hkl: [1, 0, 1], k: 0.85, idx: "{10-11}", zh: "菱面体 r", en: "Rhombohedron r" },
          { hkl: [0, 1, 1], k: 0.95, idx: "{01-11}", zh: "菱面体 z", en: "Rhombohedron z" },
          { hkl: [1, 1, 1], k: 1.14, idx: "{11-21}", zh: "三方双锥 s", en: "Trigonal bipyramid s" },
          { hkl: [5, 1, 1], k: 2.40, idx: "{51-61}", zh: "三方偏方面体 x", en: "Trigonal trapezohedron x" },
        ],
      },
      {   // Veracruz 紫水晶的典型晶习：r+m+z+s+x 完整聚形的细长变体，长径比约 5.8
        id: "slender", zh: "纤细柱状", en: "Slender prismatic",
        note: "石英 r+m+z+s+x 完整聚形（同 Mindat min-3337 Fig.4）的细长变体，韦拉克鲁斯紫水晶的典型晶习：六方柱 m 极度拉长，长径比接近 6；顶端由 r/z 菱面体收成尖锥，s、x 仍只作小面修在棱角上。",
        forms: [
          { hkl: [1, 0, 0], k: 0.20, idx: "{10-10}", zh: "六方柱", en: "Prism" },
          { hkl: [1, 0, 1], k: 1.06, idx: "{10-11}", zh: "菱面体 r", en: "Rhombohedron r" },
          { hkl: [0, 1, 1], k: 1.08, idx: "{01-11}", zh: "菱面体 z", en: "Rhombohedron z" },
          { hkl: [1, 1, 1], k: 1.20, idx: "{11-21}", zh: "三方双锥 s", en: "Trigonal bipyramid s" },
          { hkl: [5, 1, 1], k: 1.90, idx: "{51-61}", zh: "三方偏方面体 x", en: "Trigonal trapezohedron x" },
        ],
      },
      {
        id: "prismatic", zh: "标准柱状", en: "Prismatic",
        forms: [
          { hkl: [1, 0, 0], k: 0.60, idx: "{10-10}", zh: "六方柱", en: "Prism" },
          { hkl: [1, 0, 1], k: 0.85, idx: "{10-11}", zh: "菱面体 r", en: "Rhombohedron r" },
          { hkl: [0, 1, 1], k: 0.95, idx: "{01-11}", zh: "菱面体 z", en: "Rhombohedron z" },
          { hkl: [1, 1, 1], k: 1.33, idx: "{11-21}", zh: "三方双锥 s", en: "Trigonal bipyramid s", off: true },
          { hkl: [5, 1, 1], k: 3.55, idx: "{51-61}", zh: "三方偏方面体 x", en: "Trigonal trapezohedron x", off: true },
        ],
      },
      {
        id: "prismatic-short", zh: "短柱状", en: "Short prismatic",
        forms: [
          { hkl: [1, 0, 0], k: 0.78, idx: "{10-10}", zh: "六方柱", en: "Prism" },
          { hkl: [1, 0, 1], k: 0.85, idx: "{10-11}", zh: "菱面体 r", en: "Rhombohedron r" },
          { hkl: [0, 1, 1], k: 0.95, idx: "{01-11}", zh: "菱面体 z", en: "Rhombohedron z" },
          { hkl: [1, 1, 1], k: 1.48, idx: "{11-21}", zh: "三方双锥 s", en: "Trigonal bipyramid s", off: true },
          { hkl: [5, 1, 1], k: 4.40, idx: "{51-61}", zh: "三方偏方面体 x", en: "Trigonal trapezohedron x", off: true },
        ],
      },
      {   // SMORF Quartz_005（{101}+{011} 老记号 = 现代 r+z）：无柱面的双锥状——
        id: "bipyramidal", zh: "双锥状", en: "Bipyramidal",
        note: "SMORF Quartz_005 对照：只有 r、z 两套菱面体，柱面完全不发育——晶体像一颗「钻石」。柱面是开形， absence 才让双锥闭合。",
        forms: [
          { hkl: [1, 0, 1], k: 1, idx: "{10-11}", zh: "菱面体 r", en: "Rhombohedron r" },
          { hkl: [0, 1, 1], k: 0.72, idx: "{01-11}", zh: "菱面体 z", en: "Rhombohedron z" },
          { hkl: [1, 1, 1], k: 1.42, idx: "{11-21}", zh: "三方双锥 s", en: "Trigonal bipyramid s", off: true },
          { hkl: [5, 1, 1], k: 4.50, idx: "{51-61}", zh: "三方偏方面体 x", en: "Trigonal trapezohedron x", off: true },
        ],
      },
      {   // quartzpage「Trigonal habit」：缺 z 面的晶体
        id: "trigonal", zh: "三方锥状", en: "Trigonal",
        note: "quartzpage 的 Trigonal habit：晶体缺 z 菱面体——z 面通常比 r 面小，有时完全不发育（玄武岩晶洞里的紫水晶常常如此）。只剩 r 面时，锥面的三方对称一目了然。",
        forms: [
          { hkl: [1, 0, 0], k: 0.60, idx: "{10-10}", zh: "六方柱", en: "Prism" },
          { hkl: [1, 0, 1], k: 0.85, idx: "{10-11}", zh: "菱面体 r", en: "Rhombohedron r" },
        ],
      },
      {   // quartzpage「Needle quartz」
        id: "needle", zh: "针状", en: "Needle",
        note: "quartzpage 的 Needle quartz：极细长的晶体。多数针状石英呈三方习性（z 面很小或没有），道芬律习性也常见；快速生长、低温——构造活动带或上升卤水快速冷却的产物。",
        forms: [
          { hkl: [1, 0, 0], k: 0.16, idx: "{10-10}", zh: "六方柱", en: "Prism" },
          { hkl: [1, 0, 1], k: 0.85, idx: "{10-11}", zh: "菱面体 r", en: "Rhombohedron r" },
          { hkl: [0, 1, 1], k: 0.90, idx: "{01-11}", zh: "菱面体 z", en: "Rhombohedron z" },
        ],
      },
      {   // quartzpage「Cumberland habit」：m 面极小或没有的伪六方晶体
        id: "cumberland", zh: "坎伯兰型", en: "Cumberland",
        note: "quartzpage 的 Cumberland habit（以英国坎伯兰 Egremont 命名）：伪六方晶体，m 柱面极小甚至完全没有——长在葡萄状/板状赤铁矿上的亮晶。伪六方外观多半来自道芬律双晶，但晶体表面看不出任何双晶迹象（面上的台阶是缝线，与双晶无关）。这里把 r、z 取同一面距直接给出伪六方外形。",
        forms: [
          { hkl: [1, 0, 0], k: 0.92, idx: "{10-10}", zh: "六方柱", en: "Prism" },
          { hkl: [1, 0, 1], k: 0.95, idx: "{10-11}", zh: "菱面体 r", en: "Rhombohedron r" },
          { hkl: [0, 1, 1], k: 0.95, idx: "{01-11}", zh: "菱面体 z", en: "Rhombohedron z" },
        ],
      },
      {   // quartzpage「Tessin habit」：陡菱面体与 m 面交替，柱面向晶头连续变细
        id: "tessin", zh: "提契诺型", en: "Tessin",
        note: "quartzpage 的 Tessin habit（以瑞士提契诺州命名，Pennine 阿尔卑斯又称 Penninic habit）：六方柱向晶头方向连续变细——陡菱面体 {20-21}/{02-21} 与 m 柱面交替出现，顶端的 r/z 面因此很小。约 500 °C、富含 CO₂ 的流体中缓慢生长，常带宏嵌晶结构；提契诺型晶体几乎从不显道芬律习性。",
        forms: [
          { hkl: [1, 0, 0], k: 0.36, idx: "{10-10}", zh: "六方柱", en: "Prism" },
          { hkl: [2, 0, 1], k: 1.15, idx: "{20-21}", zh: "陡菱面体", en: "Steep rhombohedron" },
          { hkl: [0, 2, 1], k: 1.15, idx: "{02-21}", zh: "陡菱面体（互补）", en: "Steep rhombohedron (compl.)" },
          { hkl: [1, 0, 1], k: 0.98, idx: "{10-11}", zh: "菱面体 r", en: "Rhombohedron r" },
          { hkl: [0, 1, 1], k: 0.98, idx: "{01-11}", zh: "菱面体 z", en: "Rhombohedron z" },
        ],
      },
      {
        id: "japan-twin", zh: "日本律双晶", en: "Japan twin",
        note: "双晶面（结合面）{11-22}＝负三方双锥 ξ（比正三方双锥 s {11-21} 更平，是极罕见的晶面，夹在 r 与 z 之间）；两个体 c 轴夹角 84°33′＝84.55°（按 α-石英 a=4.9134、c=5.4052 Å 反算得 84.52°，文献实测 84°33′）。注意：绕 c 轴的双晶是道芬律 <0001>，不是日本律。ξ 面必须真的长出来（r/z 收到 k=0.80 给它让位），否则两块只在一个棱上相接。自然界里日本律几乎总是长在基质上，下方的晶头不发育——所以这里把底部切平（cutBottom），只露出 V 形的两支晶头",
        twin: { mode: "contact", plane: [1, 1, -2, 2], angle: 84.55, cutBottom: 0.20,
          demo: {
            names: ["单体 A", "单体 B", "接触视图", "日本律"],
            steps: [
              "单体 A：石英柱状晶体（m 柱面 + r/z 菱面体）——日本律双晶的第一支",
              "单体 B：沿 {11-22} 面（ξ 面）与 A 接触——两支 c 轴夹角 84°33′",
              "接触双晶：两个体只贴在结合面上，不相互穿插（与穿插双晶的区别）",
              "日本律双晶：V 形两支——平伏在基质上生长的石英标志性形态",
            ],
          } },
        forms: [
          { hkl: [1, 0, 0], k: 0.30, idx: "{10-10}", zh: "六方柱", en: "Prism" },
          { hkl: [1, 0, 1], k: 0.80, idx: "{10-11}", zh: "菱面体 r", en: "Rhombohedron r" },
          { hkl: [0, 1, 1], k: 0.80, idx: "{01-11}", zh: "菱面体 z", en: "Rhombohedron z" },
          { hkl: [1, 1, 2], k: 1.5, idx: "{11-22}", zh: "ξ 面（双晶面）", en: "ξ face (composition plane)" },
        ],
      },
      {
        id: "dauphine-twin", zh: "道芬律双晶", en: "Dauphiné twin",
        note: "石英最常见的外生双晶：两个同手性个体（只右+右，或只左+左）绕 c 轴相对转 60°（等价于转 180°——120° 旋转是结构自身的对称），穿透生长（quartzpage 的双晶表：双晶轴 [0001]、双晶面 {10-10}，结合面一栏留空——域边界不规则，没有固定结合面）。两体的锥面互为同法线平行对（A 的 r 面 ∥ B 的 z 面）：r 与 z 不可分辨，宏观外形呈伪六方习性（Gault 1949 实测重道芬双晶「all six terminal rhombohedral faces ... nearly equal in size」；quartzpage）。野外判据是 s {11-21} 与 x {51-61}：它们在两体上落在互补的方位上（A 的 s 在 60°/180°/300°，B 的在 0°/120°/240°），真实标本上往往只发育一两处，于是看得到「两个相邻的菱形 s 面」或「两个 x 面」——本模型两域各给一整套，所以 s、x 出现在全部六个方位。晶面上的缝线（sutures）是轻微取向差的亚个体边界，与双晶无关，不能当判据。这是「电性双晶」：沿 a 轴加压不产生压电极化；偏光下也看不出（相邻域同手性、旋光同向）。成因一般认为与 573 °C 的 α⇄β 转变有关（通行解释）。",
        twin: { mode: "axis", axis: [0, 0, 1], angle: 180, sweepHex: true, bothDomains: true,
          demo: {
            names: ["单体 A", "单体 B", "穿插视图", "道芬律"],
            steps: [
              "单体 A：石英个体（m 柱 + r/z 锥 + s/x 小面）——单看与普通晶体无异，s 面在 60°/180°/300° 三个方位",
              "单体 B：绕 c 轴相对转 60°（等价 180°）——同为右形，s/x 落到另一半方位（0°/120°/240°）",
              "穿插视图——两完整体半透明叠置：锥体错位互相嵌合，r 面缩进对方的 z 面之内",
              "道芬律：两域共生长，锥面扫平为六张等大面 → 伪六方习性；s/x 出现在六个方位，这就是野外判据",
            ],
          } },
        forms: [
          { hkl: [1, 0, 0], k: 0.32, idx: "{10-10}", zh: "六方柱", en: "Prism" },
          { hkl: [1, 0, 1], k: 0.85, idx: "{10-11}", zh: "菱面体 r", en: "Rhombohedron r" },
          { hkl: [0, 1, 1], k: 0.95, idx: "{01-11}", zh: "菱面体 z", en: "Rhombohedron z" },
          { hkl: [1, 1, 1], k: 1.15, idx: "{11-21}", zh: "三方双锥 s", en: "Trigonal bipyramid s" },
          { hkl: [5, 1, 1], k: 2.40, idx: "{51-61}", zh: "三方偏方面体 x", en: "Trigonal trapezohedron x" },
        ],
      },
      {
        id: "brazil-twin", zh: "巴西律双晶", en: "Brazil twin",
        note: "石英的另一种常见双晶：右形与左形个体（R+L）以 {11-20} 为双晶面反射结合——三个对称等价的结合面分别垂直于三根 a 轴，两体的 c 轴平行。镜面把 r、z、m 各自映到同方位的等距面上，所以两个体的外形逐面重合，并集与一颗单晶完全一样：只发育 m+r+z 的巴西双晶在形态上不可辨（quartzpage 作者称这种形态学巴西双晶在自然界和博物馆里都没见过）。能看出双晶的是 s {11-21} 与 x {51-61}：它们在两体上落在互补方位（A 的 s 在 60°/180°/300°，B 的在 0°/120°/240°），并集里 s、x 出现在全部六个方位——本模型默认把 s/x 勾上，就是为了把两个体看得出区别。真实标本还靠生长纹与刻蚀图辨认：柱面上比周围更亮更透明的三角形亮斑；截面上是直线与三角形拼成的图案；紫水晶在 r 面下方常有小于 1 mm 的左右旋交替薄层（多晶态）。这是「光性双晶」：左右旋光互相抵消，两侧等量时光似乎原样通过。",
        // 标准机位下双晶面法向（a3）正对镜头，拖拆解滑杆时两体是前后拉开，屏幕上几乎看不出分开；
        // 绕 c 轴转 90° 把拆解方向放进屏幕平面，同时 A、B 的 s/x 面在视野里各占一半。
        view: { yaw: 90 },
        twin: { mode: "mirror", plane: [1, 1, -2, 0], bothDomains: true,
          demo: {
            names: ["单体 A", "单体 B", "穿插视图", "巴西律"],
            steps: [
              "单体 A：右形石英（旋光右旋）——单看与普通晶体无异，s 面在 60°/180°/300° 三个方位",
              "单体 B：以 {11-20} 为镜面反射的左形石英——m/r/z 面与 A 逐面重合，只有 s/x 落到另一半方位（0°/120°/240°）",
              "穿插视图——两完整体半透明叠置：m/r/z 完全重合，只有 s/x 小面分属两个个体",
              "巴西律：光性双晶（旋光抵消）；形态上只能靠 s/x 的互补方位辨认——并集里 s、x 出现在六个方位",
            ],
          } },
        forms: [
          { hkl: [1, 0, 0], k: 0.60, idx: "{10-10}", zh: "六方柱", en: "Prism" },
          { hkl: [1, 0, 1], k: 0.85, idx: "{10-11}", zh: "菱面体 r", en: "Rhombohedron r" },
          { hkl: [0, 1, 1], k: 0.95, idx: "{01-11}", zh: "菱面体 z", en: "Rhombohedron z" },
          { hkl: [1, 1, 1], k: 1.33, idx: "{11-21}", zh: "三方双锥 s", en: "Trigonal bipyramid s" },
          { hkl: [5, 1, 1], k: 3.55, idx: "{51-61}", zh: "三方偏方面体 x", en: "Trigonal trapezohedron x" },
        ],
      },
    ],
    localities: [
      {
        id: "veracruz",
        photo: { "file": "spec_quartz_veracruz.jpg", "caption": "紫水晶晶簇与绿帘石基质，墨西哥 Las Vigas（洛杉矶县自然史博物馆藏，Eric Polk 摄）", "credit": "Eric Polk", "license": "CC BY-SA 4.0", "url": "https://commons.wikimedia.org/wiki/File:Quartz_var_amethyst.png" },
        zh: "墨西哥 · 韦拉克鲁斯紫水晶", en: "Veracruz amethyst, Piedra Parada, Mexico",
        style: "cluster", styleZh: "放射晶簇",
        habitId: "slender",
        setup: {
          base: "matrix", bg: "black", zoom: 0.80, sizeCM: 11,
          rig: "showcase", ambK: 1.0, transp: "transl",
          color: "amethyst",
          matrixCol: [0.55, 0.49, 0.34],      // 蚀变安山岩/绿帘石质褐黄基质（参考 photo-173650）
          sink: 0.28,
          // 参考 photo-173650/173935：十几根纤细柱从基质上呈放射扇形张开。晶体是实体，彼此不许穿透：
          // 分成三层深度（y = 0 / -0.32 / +0.32），同层内按 yaw 从外到内单调张开、根部横向错开，
          // 层与层之间 y 方向半厚之和小于 0.32（slender 半厚 0.149·scale），保证任意两颗都留有间隙。
          // pos.x = 根部.x + sin(yaw)·scale（pos 是晶体中心不是根）；根部错开在基质表面，不再挤在一点。
          extras: [
            // 中景层 y = 0：主晶体两侧各两根撑起主扇形
            { mineralId: "quartz", habitId: "slender", pos: [-0.603, 0.00, 0.00], scale: 0.86, yaw: -15 },
            { mineralId: "quartz", habitId: "slender", pos: [0.603, 0.00, 0.00], scale: 0.86, yaw: 15 },
            { mineralId: "quartz", habitId: "slender", pos: [-1.237, 0.00, 0.00], scale: 0.86, yaw: -44 },
            { mineralId: "quartz", habitId: "slender", pos: [1.237, 0.00, 0.00], scale: 0.86, yaw: 44 },
            // 前景层 y = -0.32：六根小柱填在扇形前面
            { mineralId: "quartz", habitId: "slender", pos: [-1.258, -0.32, 0.00], scale: 0.52, yaw: -76 },
            { mineralId: "quartz", habitId: "slender", pos: [-0.985, -0.32, 0.00], scale: 0.77, yaw: -44.9 },
            { mineralId: "quartz", habitId: "slender", pos: [-0.312, -0.32, 0.00], scale: 0.71, yaw: -13.1 },
            { mineralId: "quartz", habitId: "slender", pos: [0.321, -0.32, 0.00], scale: 0.69, yaw: 14.3 },
            { mineralId: "quartz", habitId: "slender", pos: [0.883, -0.32, 0.00], scale: 0.72, yaw: 49.9 },
            { mineralId: "quartz", habitId: "slender", pos: [1.270, -0.32, 0.00], scale: 0.57, yaw: 81.3 },
            // 后景层 y = +0.32：五根从主晶体背后探出
            { mineralId: "quartz", habitId: "slender", pos: [-1.133, 0.32, 0.00], scale: 0.57, yaw: -59.8 },
            { mineralId: "quartz", habitId: "slender", pos: [-0.784, 0.32, 0.00], scale: 0.75, yaw: -32.8 },
            { mineralId: "quartz", habitId: "slender", pos: [0.029, 0.32, 0.00], scale: 0.50, yaw: 0.6 },
            { mineralId: "quartz", habitId: "slender", pos: [0.521, 0.32, 0.00], scale: 0.69, yaw: 27 },
            { mineralId: "quartz", habitId: "slender", pos: [1.065, 0.32, 0.00], scale: 0.62, yaw: 57.9 },
          ],
        },
        text: {
          zh: "墨西哥韦拉克鲁斯州 Tatatila 市 Piedra Parada（传统上以 Las Vigas 之名行销）的紫水晶：十几根细长玻璃质水晶柱着生在绿帘石与白色石英基质上，呈放射扇形张开。颜色由柱身的淡紫向晶头渐浓，最饱和的紫聚在菱面体晶头——典型的 r+m+z 聚形，s/x 只作小面修在棱角上；柱面横纹清晰。紫水晶的紫色来自微量铁（Fe⁴⁺）经天然辐照形成色心，加热就褪色。",
          en: "Amethyst from Piedra Parada, Tatatila Municipality, Veracruz (traditionally sold as Las Vigas amethyst): a radiating fan of slender glassy prisms on epidote and white quartz matrix. The colour deepens from pale violet in the shaft to saturated purple at the rhombohedral terminations — the classic r+m+z combination with s/x only as small modifying faces; horizontal striations are visible on the prisms. Amethyst colour comes from trace iron (Fe⁴⁺) turned into colour centres by natural irradiation, and fades on heating.",
        },
        features: ["细长柱放射晶簇", "淡紫柱身·浓紫晶头", "绿帘石基质着生"],
        source: "Mindat locentry-517 / photo-173650 / photo-173935；Mindat min-3337 Quartz；EarthWonders Piedra Parada 指南",
        confidence: "medium", checked: "2026-12",
      },
      {
        id: "mango",
        photo: { "file": "spec_quartz_mango.jpg", "caption": "芒果水晶（晶头橙黄、柱身无色），哥伦比亚 Cabiche（Géry PARENT）", "credit": "Géry PARENT", "license": "CC BY-SA 4.0", "url": "https://commons.wikimedia.org/wiki/File:Quartz_with_halloysite_3.jpg" },
        zh: "哥伦比亚 · 芒果水晶", en: "Mango quartz, Colombia",
        style: "parallel", styleZh: "柱状并生",
        habitId: "needle",
        setup: {
          base: "matrix", bg: "black", zoom: 0.75, sizeCM: 14,
          rig: "showcase", ambK: 0.85, transp: "clear",
          color: "mango",
          matrixCol: [0.60, 0.40, 0.22],      // 铁染的橙褐色灰岩（参考标本的基质）
          // 附加晶体埋深（×scale）：底部晶头高 0.129·scale，再留 0.03 余量，
          // 整个底端晶头没进岩丘表面以下——着生在基质上的晶体是单端，不露另一个晶头
          sink: 0.16,
          // 针状晶习比长柱细一半多（对边宽 0.30 : 长 2），附加晶体跟着往里收；y 方向错开，晶簇才不是一张纸片。
          // 参考标本是十几根针柱围着主晶体成簇——根数从 4（主+3）加到 11（主+10）：大针 7 根撑轮廓，另外 3 根小针填缝，大小/远近错落
          extras: [
            { mineralId: "quartz", habitId: "needle", pos: [0.42, 0.14, 0.22], scale: 0.85, yaw: 10 },
            { mineralId: "quartz", habitId: "needle", pos: [-0.40, -0.20, -0.30], scale: 0.7, yaw: -16 },
            { mineralId: "quartz", habitId: "needle", pos: [-0.12, 0.36, 0.55], scale: 0.5, yaw: 24 },
            { mineralId: "quartz", habitId: "needle", pos: [0.26, -0.30, 0.05], scale: 0.78, yaw: 30 },
            { mineralId: "quartz", habitId: "needle", pos: [-0.36, 0.22, -0.15], scale: 0.62, yaw: -32 },
            { mineralId: "quartz", habitId: "needle", pos: [0.64, -0.10, 0.20], scale: 0.55, yaw: 42 },
            { mineralId: "quartz", habitId: "needle", pos: [-0.62, 0.02, 0.25], scale: 0.45, yaw: -8 },
            { mineralId: "quartz", habitId: "needle", pos: [0.08, -0.34, 0.10], scale: 0.40, yaw: 3 },
            { mineralId: "quartz", habitId: "needle", pos: [-0.20, 0.14, 0.05], scale: 0.34, yaw: -6 },
            { mineralId: "quartz", habitId: "needle", pos: [0.46, 0.24, 0.12], scale: 0.38, yaw: 20 },
          ],
        },
        text: {
          zh: "哥伦比亚 Boyacá 省 Cabiche 矿区的特产：细长的针柱状水晶，晶头被橙黄色色素浸染、不透明，柱身仍然无色透明——像切开的芒果，黄只染在朝上的晶头。色素集中在晶头（成分说法不一：铁的氧化物或埃洛石），往下渐回清水色。晶簇着生在铁染基质上，底端埋进岩里、不发育晶头，都是单端晶体。",
          en: "A specialty of Cabiche, Boyacá, Colombia: slender needle-prismatic quartz whose terminations are stained opaque orange-yellow while the prism stays water-clear — like a sliced mango, the colour sits only at the upper termination. The cluster grows on iron-stained matrix; the lower ends are buried and single-terminated.",
        },
        features: ["晶头橙黄不透明", "细长针柱", "柱身无色透明"],
        source: "Fine Art Minerals（Cabiche, Quipama, Boyacá）；The Crystal Council；Mindat Colombia",
        confidence: "medium", checked: "2026-12",
      },
      {
        id: "arkansas",
        photo: { "file": "spec_quartz_arkansas.jpg", "caption": "水晶晶簇，美国阿肯色 Collier Creek 矿（Robert M. Lavinsky）", "credit": "Robert M. Lavinsky", "license": "CC BY-SA 3.0", "url": "https://commons.wikimedia.org/wiki/File:Quartz-159797.jpg" },
        zh: "美国 · 阿肯色水晶山区", en: "Crystal Mountains, Arkansas, USA",
        style: "parallel", styleZh: "平行连生",
        habitId: "slender",
        setup: {
          base: "matrix", bg: "black", zoom: 0.94, sizeCM: 16,
          rig: "showcase", ambK: 1.0, transp: "clear",
          color: "#e6eef6",
          matrixCol: [0.61, 0.56, 0.46],      // 浅褐黄砂岩基质
          sink: 0.24,
          // 平行连生：几根细长柱几乎同向（偏角仅 ±9° 内），分三层深度错开根部（y = 0 / -0.34 / +0.34），
          // 同层相邻柱心距 > 0.38（细柱直径约 0.34·scale），彼此独立不穿插。
          extras: [
            { mineralId: "quartz", habitId: "slender", pos: [-0.514, 0.00, 0.00], scale: 0.90, yaw: -6 },
            { mineralId: "quartz", habitId: "slender", pos: [0.505, 0.00, 0.00], scale: 0.86, yaw: 7 },
            { mineralId: "quartz", habitId: "slender", pos: [-0.503, -0.34, 0.00], scale: 0.74, yaw: -8 },
            { mineralId: "quartz", habitId: "slender", pos: [0.047, -0.34, 0.00], scale: 0.78, yaw: 2 },
            { mineralId: "quartz", habitId: "slender", pos: [0.524, -0.34, 0.00], scale: 0.60, yaw: 9 },
            { mineralId: "quartz", habitId: "slender", pos: [-0.195, 0.34, 0.00], scale: 0.64, yaw: 4 },
            { mineralId: "quartz", habitId: "slender", pos: [0.271, 0.34, 0.00], scale: 0.55, yaw: -3 },
          ],
        },
        text: {
          zh: "沃希托山的砂岩晶脉（当地人叫 Crystal Mountains）是美国最著名的水晶产地：晶洞里成簇的长柱状水晶棱刃平直、水清无色、透明度极高，多根近乎平行地从浅色砂岩基质上拔起，底端埋进基质、只露朝上的晶头，大簇可达数百公斤。十九世纪中叶起商业开采至今，也是全世界收藏者亲手挖晶的圣地（Mount Ida、Hot Springs 一带）。",
          en: "The quartz veins in the Ouachita sandstones (the \"Crystal Mountains\") are America's most famous quartz source: pockets yield clusters of long, straight, water-clear prisms growing almost parallel from pale sandstone matrix, single-terminated with their bases buried; big clusters reach hundreds of pounds. Commercially mined since the mid-1800s and a mecca for dig-it-yourself collectors.",
        },
        features: ["长柱平行连生", "无色高透明", "砂岩基质"],
        source: "Mindat article 1327；USGS Bull. 973-E（Engel, 1952）",
        confidence: "high", checked: "2026-10",
      },
      {
        id: "tessin",
        photo: { "file": "spec_quartz_tessin.jpg", "caption": "石英晶簇，瑞士提契诺 Val Bedretto（Sailko）", "credit": "Sailko", "license": "CC BY 3.0", "url": "https://commons.wikimedia.org/wiki/File:Quarzo,_da_val_bedretto,_svizzera.JPG" },
        zh: "瑞士 · 提契诺阿尔卑斯裂隙", en: "Alpine fissures, Tessin, Switzerland",
        style: "single", styleZh: "裂隙单晶",
        habitId: "tessin",
        setup: {
          base: "matrix", bg: "black", zoom: 0.96, sizeCM: 13,
          rig: "showcase", ambK: 1.05, transp: "transl",
          color: "#cfe4d6",
          matrixCol: [0.38, 0.46, 0.39],      // 裂隙壁上的绿泥石
          sink: 0.18,
          extras: [
            { mineralId: "quartz", habitId: "tessin", pos: [0.716, 0.08, 0.04], scale: 0.46, yaw: 12 },  // 根部退到主晶体半宽之外，不穿插
          ],
        },
        text: {
          zh: "以瑞士提契诺州命名的「提契诺习形」（Tessin habit）：陡菱面体 {20-21}/{02-21} 与六方柱面交替出现，柱体向晶头方向连续变细，顶端的 r/z 菱面体因此很小——不是普通的短粗柱状。晶体本身无色透明，只因绿泥石包裹带一层淡绿，单晶为主，着生在片岩裂隙的绿泥石壁上、底端埋入。Gries、Bedretto 谷是经典产地；提契诺型晶体几乎从不显道芬律双晶。",
          en: "The \"Tessin habit\" (named after Tessin, Switzerland): steep rhombohedra {20-21}/{02-21} alternate with prism faces so the prism tapers continuously toward a small r/z termination — not a stubby ordinary prism. The crystal is colourless, tinted pale green only by chlorite inclusions, mostly single crystals rooted in chlorite-coated fissure walls. Classic sites include the Gries and Bedretto valleys; Tessin-habit quartz practically never shows Dauphiné twinning.",
        },
        features: ["Tessin 习形（陡菱面体收尖）", "淡绿无色", "绿泥石裂隙壁"],
        source: "Mindat loc-342794（Corno Gries）；Mindat glossary: alpine-type fissure；quartzpage.de",
        confidence: "high", checked: "2026-10",
      },
      {
        id: "guttannen",
        photo: { "file": "spec_quartz_guttannen.jpg", "caption": "烟水晶晶簇与红色萤石，瑞士 Guttannen（Elena Ternovaja 摄）", "credit": "Elena Ternovaja", "license": "CC BY-SA 3.0", "url": "https://commons.wikimedia.org/wiki/File:Rauchquarz_mit_rotem_Fluorit_-_Gutannen,_Schweiz,_1085_g.jpg" },
        zh: "瑞士 · 古坦嫩烟晶", en: "Smoky quartz, Rufibach cleft, Guttannen, Switzerland",
        style: "cluster", styleZh: "着生晶簇",
        habitId: "tessin",
        setup: {
          base: "matrix", bg: "black", zoom: 0.95, sizeCM: 15,
          rig: "showcase", ambK: 1.0, transp: "transl",
          color: "#b29e8d",                   // 淡烟褐（不是墨黑）：半透明烟晶的体色（实渲染校为淡烟色）
          matrixCol: [0.94, 0.94, 0.95],      // 浅灰白色花岗岩母岩（参考 photo-614443 的浅色岩板）
          sink: 0.18,
          // 参考 Mindat photo-614443（Joe Budd，Rufibach cleft，14.5×11.3×7.0 cm，主晶 10 cm）：
          // 主晶高直立，左侧一根大晶向外斜倚（yaw −24°）、最左端小晶略外倾；右侧两根近直立
          // （高 0.62 / 0.48），最右端两根向右外侧倾伏（yaw 52°/38°）；主晶前方两根中等晶向右
          // 斜倚（yaw 17°/18°）把主晶下半挡住，底部再撒几颗小晶填补空隙。分四层深度
          // （y = −0.52…+0.50）错开根部，12 颗附加 + 主晶共 78 对两两 SAT 正间隙。
          // pos.x = 根部.x + sin(yaw)·scale（pos 是晶体中心不是根）；根部坐标按参考照片实测换算。
          extras: [
            { mineralId: "quartz", habitId: "tessin", pos: [-0.912,  0.14, 0.00], scale: 0.57, yaw: -24 },  // 左侧大晶·向外斜倚
            { mineralId: "quartz", habitId: "tessin", pos: [-1.249,  0.08, 0.00], scale: 0.24, yaw: -7 },   // 最左小晶
            { mineralId: "quartz", habitId: "tessin", pos: [0.468,  0.22, 0.00], scale: 0.62, yaw: -2 },    // 右侧高晶（后排）
            { mineralId: "quartz", habitId: "tessin", pos: [0.607, -0.16, 0.00], scale: 0.48, yaw: -4 },    // 右侧中晶（中排）
            { mineralId: "quartz", habitId: "tessin", pos: [-0.221, -0.44, 0.00], scale: 0.34, yaw: 17 },   // 主晶前·左中晶
            { mineralId: "quartz", habitId: "tessin", pos: [0.029, -0.52, 0.00], scale: 0.32, yaw: 18 },    // 主晶前·右中晶
            { mineralId: "quartz", habitId: "tessin", pos: [1.052,  0.02, 0.00], scale: 0.32, yaw: 52 },    // 最右斜晶
            { mineralId: "quartz", habitId: "tessin", pos: [1.032,  0.32, 0.00], scale: 0.28, yaw: 38 },    // 最右后斜晶
            { mineralId: "quartz", habitId: "tessin", pos: [-0.465, -0.28, 0.00], scale: 0.20, yaw: 10 },   // 左前小晶
            { mineralId: "quartz", habitId: "tessin", pos: [0.383, -0.42, 0.00], scale: 0.22, yaw: 6 },     // 右前小晶
            { mineralId: "quartz", habitId: "tessin", pos: [0.248,  0.50, 0.00], scale: 0.30, yaw: -10 },   // 后排小晶
            { mineralId: "quartz", habitId: "tessin", pos: [-0.336,  0.46, 0.00], scale: 0.34, yaw: 4 },    // 左后中晶
          ],
        },
        text: {
          zh: "瑞士伯尔尼高地 Guttannen 的 Rufibach 裂隙（Rufibachkluft）：1966 年由 Rufibach 兄弟在 Vorderer Zinggenstock 北坡约 2650 米处发现，是瑞士最大的高山型晶洞之一（纵深 33 米、宽 6 米、高 3 米），近二十年开采出逾四吨以烟晶为主的标本。这里的烟晶是淡烟褐色而非墨黑：半透明晶柱着生在浅灰白色花岗岩母岩上，主晶可高达 10 厘米，柱身向上以陡菱面体收成尖锐的提契诺式晶头，内部常带深色烟晶幻影与针状包裹体——颜色来自天然辐照产生的色心，薄处与晶头色浅、厚处烟色更浓。",
          en: "The Rufibach cleft (Rufibachkluft), Guttannen, Bernese Oberland: discovered in 1966 by the Rufibach brothers on the north slope of the Vorderer Zinggenstock at about 2,650 m, one of the largest Swiss alpine clefts (33 m deep, 6 m wide, 3 m high), worked for nearly two decades and yielding over four tons of mainly smoky quartz. These crystals are translucent light smoky-brown rather than black morion: they grow on pale grey granite matrix, the main crystal reaches 10 cm and tapers upward through steep rhombohedral faces to a sharp Tessin-style termination, often with dark smoky phantoms and needle inclusions — the colour comes from radiation-induced colour centres, paler where thin and near the tip, deeper where thick.",
        },
        features: ["淡烟褐·半透明", "Tessin 尖头主晶 10 cm", "浅灰花岗岩母岩", "着生晶簇"],
        source: "Mindat loc-192978（Rufibach cleft）；photo-614443（Joe Budd，14.5×11.3×7.0 cm，主晶 10 cm）；photo-477101；photo-648190；Stalder et al. 1998 Mineralienlexikon der Schweiz；Artl & Bolliger 2020",
        confidence: "high", checked: "2026-12",
      },
    ],
  },
  {
    id: "calcite",
    photo: { "file": "calcite.jpg", "caption": "方解石晶体，美国俄亥俄 Pugh 采石场（James St. John）", "credit": "James St. John", "license": "CC BY 2.0", "url": "https://commons.wikimedia.org/wiki/File:Calcite_crystals_(Pugh_Quarry,_near_Custar,_Ohio,_USA)_1.jpg" },
  defColor: "#e8e6dd",
  luster: "glass", transp: "clear", inclusion: "fluid",      // 玻璃光泽（Mindat: Vitreous，解理面珍珠光泽），冰洲石无色透明——之前误标金刚
    zh: "方解石", en: "Calcite", formula: "CaCO₃",
    system: "trigonal", pointGroup: "-3m",
    confidence: "high", source: "a = 4.990、c = 17.061 Å（Dana）；{10-14} 面角 74°55′",
    cell: { a: 4.990, b: 4.990, c: 17.061, alpha: 90, beta: 90, gamma: 120 },
    cellText: "a = b = 4.990 Å，c = 17.061 Å，γ = 120°",
    colors: [
      { zh: "无色", en: "Iceland spar", hex: "#e8e6dd" },
      { zh: "蜜黄", en: "Honey", hex: "#d8b872" },
      { zh: "玫瑰", en: "Rose", hex: "#d59a9a" },
    ],
    intro: {
      zh: "菱面体 {10-14} 的三组解理面互成 74°55′，是整个结晶学最常用的面角锚点；偏三角面体 {21-32} 就是「犬牙石」。",
      en: "The rhombohedron {10-14} cleaves at 74°55′ — the most-quoted interfacial angle in crystallography; the scalenohedron {21-31} is the \"dog-tooth spar\".",
    },
    about: {
      zh: "石灰岩和大理石的主角，也是「冰洲石」的学名——那种能把字切成两个影的透明晶体就是它。三组解理拼成标准菱面体，一敲就顺着解理碎成小块。",
      where: "冰岛 Helgustadir（冰洲石老产地）；国内贵州、广西、湖南的溶洞和石灰岩里遍地都是。",
      hard: "3（小刀一划一个白痕，是最软的常见矿物之一）",
      spot: "菱面体 + 三组解理 + 双折射（透过它看字有重影）；遇盐酸冒泡。",
    },
    habits: [
      {
        id: "rhombohedron", zh: "菱面体", en: "Rhombohedron",
        forms: [{ hkl: [1, 0, 4], k: 1, idx: "{10-14}", zh: "菱面体（解理菱面体）", en: "Rhombohedron" }],
      },
      {
        id: "dogtooth", zh: "犬牙石（偏三角面体）", en: "Dog-tooth spar",
        note: "SMORF Calcite_1719 对照（{2131} 老记号 → 现代 {21-32}，老晶胞 c 减半）：12 个偏三角面绕腰部，{10-14} 菱面体截出平头与尖角——经典犬牙石。",
        note: "SMORF Calcite_1719（{2131} modified）实测面族：柱面 + 偏三角面体 + 菱面体复合——老记号 {2131} 的真实形态。",
        forms: [
          { hkl: [1, 0, 0], k: 1, idx: "{10-10}", zh: "三方柱 m", en: "Prism" },
          { hkl: [1, 1, 0], k: 2.38, idx: "{11-20}", zh: "三方柱 a", en: "Prism" },
          { hkl: [1, 0, 1], k: 0.75, idx: "{10-11}", zh: "三方双锥（斜面）", en: "Scalenohedron" },
          { hkl: [3, 0, 2], k: 1.75, idx: "{30-32}", zh: "偏三角面体", en: "Scalenohedron" },
        ],
      },
      {
        id: "nailhead", zh: "钉头石（板状）", en: "Nailhead spar",
        note: "SMORF Calcite_0010 对照（{021}+{101} 老记号 → {01-12}+{10-14}）：扁平菱面体沿底面拉宽，像一排钉子头。",
        note: "SMORF Calcite_0010（{021}+{101}）实测面族：扁平菱面体 {10-12} 为主。",
        forms: [
          { hkl: [1, 0, -2], k: 1, idx: "{10-12}", zh: "扁平菱面体", en: "Flat rhombohedron" },
          { hkl: [1, 0, 0], k: 0.93, idx: "{10-10}", zh: "三方柱", en: "Prism" },
          { hkl: [2, 0, 3], k: 1.87, idx: "{20-23}", zh: "偏三角面体（边缘）", en: "Scalenohedron" },
        ],
      },    ],
  },
  {
    id: "topaz",
    photo: { "file": "topaz.jpg", "caption": "黄玉晶体与烟晶，巴基斯坦斯卡都（Parent Géry）", "credit": "Parent Géry", "license": "CC BY-SA 3.0", "url": "https://commons.wikimedia.org/wiki/File:Topaze,_quartz_fum%C3%A9_1.jpg" },
  defColor: "#e0b169",
  luster: "glass", transp: "clear", inclusion: "fluid",
    zh: "黄玉（托帕石）", en: "Topaz", formula: "Al₂SiO₄(F,OH)₂",
    system: "orthorhombic", pointGroup: "mmm",
    confidence: "high", source: "a = 4.6495、b = 8.7968、c = 8.3925 Å（Dana）",
    cell: { a: 4.6495, b: 8.7968, c: 8.3925, alpha: 90, beta: 90, gamma: 90 },
    cellText: "a = 4.6495 Å，b = 8.7968 Å，c = 8.3925 Å，α = β = γ = 90°",
    colors: [
      { zh: "无色", en: "Colorless", hex: "#e9f0f3" },
      { zh: "蜜黄", en: "Imperial", hex: "#e0b169" },
      { zh: "蓝", en: "Swiss blue", hex: "#7fb6d8" },
    ],
    about: {
      zh: "斜方晶系最有名的代表：三根轴互相垂直但都不等长，所以晶体总是「瘦高条」而不是立方体。天然黄玉常常巨大——一块拳头大的完整晶体并不稀奇。市面上的蓝色托帕石几乎都是辐照改色过的。",
      where: "巴西 Minas Gerais（帝国托帕石的故乡）、巴基斯坦、俄罗斯乌拉尔、日本（三瓶山越後黃玉）。",
      hard: "8（能划伤石英，但怕磕碰——有一组完全解理，一摔就顺理解开）",
      spot: "玻璃光泽 + 柱状 + 一端常带斜面；蓝色太鲜艳反而要当心是处理过的。",
    },
    intro: {
      zh: "斜方晶系的招牌矿物：{110} 斜方柱配上 {101}、{011} 两组截切面，是标准的高温热液巨晶。注意它和「玉」没有半点关系。",
      en: "The flagship orthorhombic mineral: {110} prism with {101} and {011} truncations, a standard pegmatite giant. Nothing to do with jade.",
    },
    habits: [
      /* 晶型数据取自 SMORF（www.smorf.nl，Goldschmidt《晶体形态图谱》数字化库）：
         单形清单 = SMORF 描述字段（老 3 指数记号，托帕石老晶胞 = 现代晶胞，记号直接通用）；
         面距比 = .bin 顶点解析实测（Topaz_215/188/208）。三晶体的 SMORF 描述：
           215（Miask）{120}+{001}+{011}｜188（Brazil）{100}+{021}+{110}｜208（Minas）{110}+{120}+{021}+{111}
         与轴交换后解析的高置信面族（{001}/{100} 钉面、{120}/{110} 柱面）完全吻合。 */
      {
        id: "prismatic", zh: "柱状（Miask 型）", en: "Prismatic (Miask)",
        forms: [
          { hkl: [1, 2, 0], k: 1, idx: "{120}", zh: "斜方柱（主柱面）", en: "Prism" },
          { hkl: [0, 0, 1], k: 0.62, idx: "{001}", zh: "底面", en: "Pinacoid" },
          { hkl: [0, 1, 1], k: 0.85, idx: "{011}", zh: "斜方柱（斜端面）", en: "Dome" },
        ],
      },
      {
        id: "tabular", zh: "板状（Brazil 型）", en: "Tabular (Brazil)",
        forms: [
          { hkl: [1, 0, 0], k: 1, idx: "{100}", zh: "轴面 a（板面）", en: "Pinacoid" },
          { hkl: [1, 1, 0], k: 0.75, idx: "{110}", zh: "斜方柱", en: "Prism" },
          { hkl: [0, 2, 1], k: 1.1, idx: "{021}", zh: "斜方柱（斜端面）", en: "Dome" },
        ],
      },
      {
        id: "dipyramidal", zh: "复锥柱状（Minas 型）", en: "Dipyramidal (Minas)",
        forms: [
          { hkl: [1, 1, 0], k: 1, idx: "{110}", zh: "斜方柱", en: "Prism" },
          { hkl: [1, 2, 0], k: 0.72, idx: "{120}", zh: "斜方柱", en: "Prism" },
          { hkl: [0, 2, 1], k: 0.87, idx: "{021}", zh: "斜方柱（斜端面）", en: "Dome" },
          { hkl: [1, 1, 1], k: 0.88, idx: "{111}", zh: "斜方双锥", en: "Bipyramid" },
        ],
      },
    ],
  },
  {
    id: "aragonite",
    photo: { "file": "aragonite.jpg", "caption": "文石晶体，西班牙 Los Molinillos（JJ Harrison）", "credit": "JJ Harrison", "license": "CC BY-SA 4.0", "url": "https://commons.wikimedia.org/wiki/File:Aragonite_crystal_-_Los_Molinillos,_Ceunca,_Spain_-_4x3.6x3.5cm_100g.jpg" },
  defColor: "#e9e4d6",
  luster: "glass", transp: "clear", inclusion: "fluid",      // 玻璃光泽；透明档按最高品级（宝石级文石透明，常见半透明）
    zh: "文石", en: "Aragonite", formula: "CaCO₃",
    system: "orthorhombic", pointGroup: "mmm",
    confidence: "high", source: "a = 4.9614、b = 7.9671、c = 5.7404 Å（Dana）",
    cell: { a: 4.9614, b: 7.9671, c: 5.7404, alpha: 90, beta: 90, gamma: 90 },
    cellText: "a = 4.9614 Å，b = 7.9671 Å，c = 5.7404 Å，α = β = γ = 90°",
    colors: [
      { zh: "白", en: "White", hex: "#e9e4d6" },
      { zh: "淡紫", en: "Lilac", hex: "#a98bb5" },
    ],
    intro: {
      zh: "与方解石同成分、不同晶系（斜方 vs 三方）——「同质多象」的标准例子，常成假六方三连晶。",
      en: "Same chemistry as calcite but orthorhombic rather than trigonal — the classic polymorph pair, often forming pseudo-hexagonal trillings.",
    },
    about: {
      zh: "方解石的「孪生兄弟」：化学成分一模一样，但原子排成了斜方晶系，于是长成针状、柱状的晶体，而且更喜欢成群扎堆、扭成假六方。热水泉口边那层白白的「钙华」多半是它。",
      where: "西班牙、意大利西西里（经典产地）；国内云南、西藏的温泉边和溶洞里常见。",
      hard: "3.5–4（比方解石略硬，一样怕酸）",
      spot: "针状/柱状集合体、常带蓝白色荧光；加热会变成方解石粉末。",
    },
    habits: [
      {
        id: "prismatic", zh: "柱状", en: "Prismatic",
        note: "真实文石是沿 c 延长的斜方柱：{110} 四条棱柱面占满，{010} 与 {011} 只做窄窄的截切，{001} 把两端收住。旧版把 {010}/{001} 的 k 收到 0.65/0.8，等于让两个板面狠狠切进来，结果压成一块板——那不是文石。",
        forms: [
          { hkl: [1, 1, 0], k: 1, idx: "{110}", zh: "斜方柱", en: "Prism" },
          { hkl: [0, 1, 0], k: 1.5, idx: "{010}", zh: "板面", en: "Pinacoid b" },
          { hkl: [0, 1, 1], k: 1.3, idx: "{011}", zh: "斜方柱", en: "Dome" },
          { hkl: [0, 0, 1], k: 2.0, idx: "{001}", zh: "底面", en: "Pinacoid c" },
        ],
      },
    ],
  },
  {
    id: "gypsum",
    photo: { "file": "gypsum.jpg", "caption": "石膏晶体，法国 Carresse-Cassaber（Didier Descouens）", "credit": "Didier Descouens", "license": "CC BY-SA 4.0", "url": "https://commons.wikimedia.org/wiki/File:Gypse_Caresse.jpg" },
  defColor: "#eae7e0",
  luster: "glass", transp: "clear", inclusion: "none",       // 玻璃光泽、解理面珍珠光泽（透石膏 selenite 完全透明）——蜡状是雪花石膏那种块状的，不是晶体
    zh: "石膏", en: "Gypsum", formula: "CaSO₄·2H₂O",
    system: "monoclinic", pointGroup: "2/m",
    confidence: "medium", source: "a = 5.6794、b = 15.1774、c = 6.2867 Å，β = 118.43°（待复核）",
    cell: { a: 5.6794, b: 15.1774, c: 6.2867, alpha: 90, beta: 118.43, gamma: 90 },
    cellText: "a = 5.6794 Å，b = 15.1774 Å，c = 6.2867 Å，β = 118.43°",
    colors: [
      { zh: "白", en: "White", hex: "#eae7e0" },
      { zh: "蜜色", en: "Honey", hex: "#d9c49a" },
    ],
    intro: {
      zh: "板状晶体以 {010} 为最大面；单斜晶系的 b 轴是唯一轴，c 轴斜插——这正是「单斜」三个字的来历。",
      en: "Tabular plates dominated by {010}; the unique b axis plus the inclined c is exactly what \"monoclinic\" means.",
    },
    about: {
      zh: "透明的那种叫「透石膏」，能剥成薄片写字。沙漠里长的「沙漠玫瑰」是它——一群板状晶体围着一粒沙子抱成花的样子。单斜晶系的代表矿物。",
      where: "墨西哥 Naica（水晶洞里的巨晶）、美国新墨西哥（沙漠玫瑰）；国内湖北、山西的石膏矿。",
      hard: "2（指甲就能划动）",
      spot: "一组极完全解理（能撕成薄片）、玻璃光泽（解理面上泛珍珠光）、软到没朋友。",
    },
    habits: [
      {
        id: "tabular", zh: "板状", en: "Tabular",
        forms: [
          { hkl: [0, 1, 0], k: 0.7, idx: "{010}", zh: "板面", en: "Pinacoid b" },
          { hkl: [1, 1, 0], k: 1, idx: "{110}", zh: "斜方柱", en: "Prism" },
          { hkl: [0, 0, 1], k: 1, idx: "{001}", zh: "底面", en: "Pinacoid c" },
        ],
      },
    ],
  },
  {
    id: "albite",
    photo: { "file": "albite.jpg", "caption": "钠长石晶体，奥地利齐勒河谷（Didier Descouens）", "credit": "Didier Descouens", "license": "CC BY-SA 3.0", "url": "https://commons.wikimedia.org/wiki/File:Albite2.jpg" },
  defColor: "#ece9e4",
  luster: "glass", transp: "clear", inclusion: "tourm",      // 玻璃光泽；清透板状晶体可达透明（常见半透明，按最高取）
    zh: "斜长石（钠长石）", en: "Albite", formula: "NaAlSi₃O₈",
    system: "triclinic", pointGroup: "-1",
    confidence: "medium", source: "a = 8.137、b = 12.785、c = 7.174 Å，α = 94.26°、β = 116.60°、γ = 87.67°（待复核）",
    cell: { a: 8.137, b: 12.785, c: 7.174, alpha: 94.26, beta: 116.60, gamma: 87.67 },
    cellText: "a = 8.137，b = 12.785，c = 7.174 Å；α = 94.26°，β = 116.60°，γ = 87.67°",
    colors: [
      { zh: "白", en: "White", hex: "#ece9e4" },
      { zh: "淡蓝", en: "Pale blue", hex: "#b9cfe0" },
    ],
    intro: {
      zh: "三斜晶系：三个轴都不垂直、三个角都不等，只有对称中心。板状外形配钠长石律聚片双晶最有名。",
      en: "Triclinic: no two axes perpendicular, no two angles equal, only a centre of symmetry. Tabular crystals plus albite-law polysynthetic twinning.",
    },
    about: {
      zh: "长石家族里最常见的一员，也是三斜晶系的代表：三个夹角全都不是 90°，所以晶体长得「歪」。月光石那种柔和的蓝光就来自长石内部的细微片状结构。",
      where: "加拿大 Mont Saint-Hilaire（精品）、巴基斯坦；国内花岗岩里遍地都是。",
      hard: "6–6.5（小刀划不动，但明显软于石英）",
      spot: "板状 + 一组解理 + 玻璃光泽；把晶体泡在水里看反光，聚片双晶会显出平行的细纹。",
    },
    habits: [
      {
        id: "tabular", zh: "板状", en: "Tabular",
        forms: [
          { hkl: [0, 1, 0], k: 0.75, idx: "{010}", zh: "板面", en: "Pinacoid b" },
          { hkl: [0, 0, 1], k: 0.9, idx: "{001}", zh: "底面", en: "Pinacoid c" },
          { hkl: [1, 1, 0], k: 0.8, idx: "{110}", zh: "斜柱面", en: "Prism" },
          { hkl: [1, -1, 0], k: 0.8, idx: "{1-10}", zh: "斜柱面", en: "Prism" },
        ],
      },
    ],
  },
  {
    id: "orthoclase",
    photo: { "file": "orthoclase.jpg", "caption": "正长石双晶，巴西米纳斯吉拉斯（Didier Descouens）", "credit": "Didier Descouens", "license": "CC BY-SA 4.0", "url": "https://commons.wikimedia.org/wiki/File:OrthoclaseBresil.jpg" },
  defColor: "#d4886e",
  luster: "glass", transp: "transl", inclusion: "none",     // 玻璃光泽；完整晶体半透明（透长石才透明）
    zh: "正长石", en: "Orthoclase", formula: "KAlSi₃O₈",
    system: "monoclinic", pointGroup: "2/m",
    confidence: "high", source: "a = 8.562、b = 12.996、c = 7.193 Å，β = 115.93°；晶型 SMORF/Goldschmidt Atlas（Orthoclase_410/058/064/174/165）",
    cell: { a: 8.562, b: 12.996, c: 7.193, alpha: 90, beta: 115.93, gamma: 90 },
    cellText: "a = 8.562，b = 12.996，c = 7.193 Å；β = 115.93°（单斜，唯一轴 b）",
    colors: [
      { zh: "肉红", en: "Flesh pink", hex: "#d4886e" },
      { zh: "灰白", en: "Grayish white", hex: "#d9d5cf" },
      { zh: "无色", en: "Colorless", hex: "#e6e9ee" },
    ],
    intro: {
      zh: "钾长石的代表，长石家族两大主力之一。名字的本意就是「直的裂开」——{001} 与 {010} 两组解理恰好近 90° 相交。单斜晶系，β ≈ 116°：c 轴斜插在 a、b 之间。一对贯穿双晶（卡斯巴）、一对接触双晶（巴温诺、曼尼巴）是结晶学教材的常驻嘉宾。",
      en: "The classic K-feldspar: its name means \"straight fracture\", for the two cleavages {001}∧{010} meeting at nearly 90°. Monoclinic with β ≈ 116°; home of the Carlsbad, Baveno and Manebach twins.",
    },
    about: {
      zh: "花岗岩、伟晶岩里最常见的矿物之一，肉红色来自微量的铁。与钠长石轮流出溶，长成无数细小的条纹，就是「条纹长石」。冰长石是它的无色透明变种，瑞士阿尔卑斯裂隙里的精品。",
      where: "挪威 Langesundsfjord（Brögger 的板状晶体）、捷克 Karlovy Vary（卡斯巴双晶类型地）、瑞士 Binntal（巴温诺/曼尼巴双晶）；国内福建、湖南的伟晶岩。",
      hard: "6（小刀划不动，但明显软于石英）",
      spot: "{010} 与 {001} 两组近 90° 解理 + 肉红色 + 三种著名双晶（卡斯巴/巴温诺/曼尼巴）。",
    },
    habits: [
      {   // SMORF Orthoclase_410「Tabular {010}」（Brögger 1890, Langesundsfjord, Norway）
        id: "tabular", zh: "板状", en: "Tabular",
        note: "SMORF Orthoclase_410（Brögger 1890，挪威 Langesundsfjord）：{010} 板面占绝对优势——面距只有晶宽的 6%，典型薄板；{130} 柱面与 {101} 轴面收边。面间夹角按角度指纹法核对（{130}∧{010} 理论 29.29° / 实测 29.26°）。",
        forms: [
          { hkl: [0, 1, 0], k: 0.127, idx: "{010}", zh: "b 轴面", en: "b pinacoid" },
          { hkl: [1, 3, 0], k: 1.848, idx: "{130}", zh: "{130} 柱面", en: "{130} prism" },
          { hkl: [1, 0, 1], k: 3.141, idx: "{101}", zh: "{101} 轴面", en: "{101} pinacoid" },
        ],
      },
      {   // SMORF Orthoclase_058「{110},{010},{001},{201}, modified」（Rose 1823）
        id: "classic", zh: "经典组合", en: "Rose combination",
        note: "SMORF Orthoclase_058（Rose 1823）：{110} m 柱面 + {010}/{001} 轴面 + y{201}——教科书正长石的标准组合，各面面距取自网格实测（角度指纹核对）。",
        forms: [
          { hkl: [0, 1, 0], k: 1.025, idx: "{010}", zh: "b 轴面", en: "b pinacoid" },
          { hkl: [1, 1, 0], k: 1.406, idx: "{110}", zh: "m 柱面", en: "m prism" },
          { hkl: [0, 0, 1], k: 2.4, idx: "{001}", zh: "c 轴面", en: "c pinacoid" },
          { hkl: [2, 0, 1], k: 3.065, idx: "{201}", zh: "y 轴面", en: "y pinacoid" },
        ],
      },
      {   // SMORF Orthoclase_064「Karlsbad law twin」（Elbogen, Bohemia——卡斯巴双晶类型地）
        id: "carlsbad-twin", zh: "卡斯巴双晶", en: "Carlsbad twin",
        note: "卡斯巴律：贯穿双晶，双晶轴 [001]（绕 c 转 180°），结合面∥{010}（side pinacoid）。两个体以竖直 {010} 面相邻、各在一侧，沿 c 再错位约 1/3 晶高——两个屋顶一高一低，之间形成深 V 形凹角（re-entrant），底部另一体终端伸出（Mindat：「twinning axis is the c axis, rotation of 180 degrees, contact surface parallel to the side pinacoid」）。正长石最著名的双晶，命名源自捷克 Karlovy Vary 旁的 Elbogen（今 Loket）；SMORF Orthoclase_064 即 Elbogen 的卡斯巴双晶实体。",
        twin: { mode: "axis", axis: [0, 0, 1], angle: 180, axisShift: -2.4, shiftB: 0.95,
          demo: {
            names: ["单体 A", "单体 B", "穿插视图", "卡斯巴"],
            steps: [
              "单体 A：正长石细柱个体——{110} m 柱面 + {010} 侧面，{101} 屋顶终端 + 小 {001} 顶面",
              "单体 B：绕 c 轴 [001] 转 180°，以 {010} 竖直面与 A 相邻（各在一侧），沿 c 错位约 1/3 晶高",
              "两体穿插结合——两个屋顶一高一低，之间形成深 V 形凹角（re-entrant），底部另一体终端伸出",
              "卡斯巴双晶：贯穿双晶（双晶轴 [001]，结合面∥{010}）——正长石最著名的双晶",
            ],
          } },
        forms: [
          { hkl: [1, 1, 0], k: 1.0, idx: "{110}", zh: "m 柱面", en: "m prism" },
          { hkl: [0, 1, 0], k: 1.15, idx: "{010}", zh: "b 轴面（结合面）", en: "b pinacoid" },
          { hkl: [1, 0, 1], k: 2.1, idx: "{101}", zh: "{101} 屋顶面", en: "{101} dome" },
          { hkl: [0, 0, 1], k: 3.6, idx: "{001}", zh: "c 轴面（小顶面）", en: "c pinacoid" },
        ],
      },
      {   // SMORF Orthoclase_174「Baveno law twin」（Slieve Corra, Ireland）
        id: "baveno-twin", zh: "巴温诺双晶", en: "Baveno twin",
        note: "巴温诺律：接触双晶，双晶面 {021}（n 轴面）。两个体以 {021} 为镜面反射贴合，常呈肘状并排。命名自意大利 Lago Maggiore 的 Baveno 产地；SMORF Orthoclase_174 为爱尔兰 Slieve Corra 的巴温诺双晶实体。",
        twin: { mode: "contact", plane: [0, 2, 1],
          demo: {
            names: ["单体 A", "单体 B", "接触视图", "巴温诺"],
            steps: [
              "单体 A：正长石个体——{021} 面发育，它就是双晶面",
              "单体 B：以 {021} 面为镜面反射——两体沿结合面并排贴生长",
              "接触双晶——两体只贴在 {021} 结合面上，不相互穿插",
              "巴温诺双晶：接触双晶（双晶面 {021}）——命名自意大利 Baveno，正长石常见双晶",
            ],
          } },
        forms: [
          { hkl: [0, 1, 0], k: 0.30, idx: "{010}", zh: "b 轴面", en: "b pinacoid" },
          { hkl: [1, 1, 0], k: 1.406, idx: "{110}", zh: "m 柱面", en: "m prism" },
          { hkl: [0, 2, 1], k: 0.936, idx: "{021}", zh: "n 轴面（双晶面）", en: "n pinacoid (twin plane)" },
          { hkl: [0, 0, 1], k: 1.33, idx: "{001}", zh: "c 轴面", en: "c pinacoid" },
        ],
      },
      {   // SMORF Orthoclase_165「Multiple Manebach- and Baveno law twin」（Binntal, Switzerland）
        id: "manebach-twin", zh: "曼尼巴双晶", en: "Manebach twin",
        note: "曼尼巴律：接触双晶，双晶面 {001}（c 轴面）。两个体沿 {001} 镜面反射叠置成板状，c 轴反向平行。命名自德国图林根 Manebach 产地；SMORF Orthoclase_165 为瑞士 Binntal 的曼尼巴-巴温诺复合双晶实体。",
        twin: { mode: "contact", plane: [0, 0, 1],
          demo: {
            names: ["单体 A", "单体 B", "接触视图", "曼尼巴"],
            steps: [
              "单体 A：正长石个体——{001} 面发育，它就是双晶面",
              "单体 B：以 {001} 面为镜面反射——两体沿 {001} 贴合成板状叠置",
              "接触双晶——结合面 {001}，两体上下叠置（不穿插）",
              "曼尼巴双晶：接触双晶（双晶面 {001}）——命名自德国 Manebach，常与巴温诺律同体出现",
            ],
          } },
        forms: [
          { hkl: [0, 1, 0], k: 1.025, idx: "{010}", zh: "b 轴面", en: "b pinacoid" },
          { hkl: [1, 1, 0], k: 1.406, idx: "{110}", zh: "m 柱面", en: "m prism" },
          { hkl: [0, 0, 1], k: 1.2, idx: "{001}", zh: "c 轴面（双晶面）", en: "c pinacoid (twin plane)" },
          { hkl: [1, 0, 1], k: 3.141, idx: "{101}", zh: "{101} 轴面", en: "{101} pinacoid" },
        ],
      },
    ],
  },
  {
    id: "rhodochrosite",
    photo: { "file": "rhodochrosite.jpg", "caption": "菱锰矿晶体与基岩，秘鲁（JJ Harrison）", "credit": "JJ Harrison", "license": "CC BY-SA 4.0", "url": "https://commons.wikimedia.org/wiki/File:Rhodochrosite_on_Matrix_-_Peru.jpg" },
  defColor: "#e0899c",
  luster: "glass", transp: "transl", inclusion: "none",     // 玻璃光泽；完整晶体常半透明
    zh: "菱锰矿", en: "Rhodochrosite", formula: "MnCO₃",
    system: "trigonal", pointGroup: "-3m",
    confidence: "high", source: "a = 4.7774、c = 15.6694 Å（Dana）",
    cell: { a: 4.7774, b: 4.7774, c: 15.6694, alpha: 90, beta: 90, gamma: 120 },
    cellText: "a = 4.7774 Å，c = 15.6694 Å，α = β = 90°，γ = 120°（方解石族）",
    colors: [
      { zh: "粉红", en: "Rose", hex: "#e0899c" },
      { zh: "深红", en: "Deep red", hex: "#c05a6e" },
      { zh: "褐", en: "Brownish", hex: "#b08a72" },
    ],
    intro: {
      zh: "方解石族的锰成员：碳酸锰结晶成三方晶系，菱面体习性。阿根廷印卡废矿的层状红纹石切片最有名；完整粉红菱面体则以美国科罗拉多 Sweet Home 矿为至尊。",
      en: "The manganese member of the calcite group: MnCO₃ in the trigonal rhombohedral class. Banded Argentina material is famous, but pristine pink rhombohedra from Colorado's Sweet Home mine are the pinnacle.",
    },
    about: {
      zh: "「玫瑰」这个名字不是白叫的——好的菱锰矿粉红得像花瓣。质软（4）又怕酸，是收藏柜里的娇客。阿根廷的层状品种常切做成饰面。",
      where: "阿根廷 Capillitas（层状红纹石）、美国科罗拉多 Sweet Home Mine（世界最佳菱面体）、南非卡拉哈里锰田。",
      hard: "4（与萤石同档，怕磕碰也怕酸）",
      spot: "菱面体解理三组 + 粉红色 + 遇酸起泡（碳酸盐）。",
    },
    habits: [
      {
        id: "rhombohedron", zh: "菱面体", en: "Rhombohedron",
        forms: [{ hkl: [1, 0, -2], k: 1, idx: "{10-12}", zh: "菱面体", en: "Rhombohedron" }],
      },
      {
        id: "scalenohedron", zh: "偏三角面体", en: "Scalenohedron",
        forms: [
          { hkl: [2, 1, -4], k: 1, idx: "{21-34}", zh: "偏三角面体", en: "Scalenohedron" },
          { hkl: [1, 0, -1], k: 0.75, idx: "{10-11}", zh: "菱面体（端部截切）", en: "Rhombohedron" },
        ],
      },
    ],
  },
  {
    id: "tourmaline",
    photo: { "file": "tourmaline.jpg", "caption": "锂电气石与水晶，阿富汗 Paprok（Géry PARENT）", "credit": "Géry PARENT", "license": "CC0", "url": "https://commons.wikimedia.org/wiki/File:Elbaite_(Afghanistan).jpg" },
  defColor: "#2f9e77",
  luster: "glass", transp: "transl", inclusion: "none",     // 玻璃光泽；宝石级透明但多色带
    zh: "电气石", en: "Tourmaline", formula: "Na(Li,Al)₃Al₆(BO₃)₃Si₆O₁₈(OH)₄",
    system: "trigonal", pointGroup: "3m",
    confidence: "high", source: "a = 15.849、c = 7.103 Å（elbaite，Dana）",
    cell: { a: 15.849, b: 15.849, c: 7.103, alpha: 90, beta: 90, gamma: 120 },
    cellText: "a = 15.849 Å，c = 7.103 Å，α = β = 90°，γ = 120°（锂电气石）",
    colors: [
      { zh: "绿", en: "Green", hex: "#2f9e77" },
      { zh: "粉红", en: "Rubellite", hex: "#d4526e" },
      { zh: "蓝", en: "Indicolite", hex: "#3a6fb0" },
      { zh: "西瓜", en: "Watermelon", hex: "#d46a8a" },
    ],
    intro: {
      zh: "三方晶系 3m 点群的矿物代表：柱面纵纹、横截面球面三角形，加热或摩擦会带静电（「电气」之名由此而来）。锂电气石的色彩从绿到粉红到蓝，一块晶体上还能分段变色。",
      en: "The flagship 3m mineral: striated prisms with rounded-triangular cross-sections, pyroelectric and piezoelectric (hence the name). Elbaite runs from green to pink to blue, often zoned along the prism.",
    },
    about: {
      zh: "宝石界配色最全的矿物：绿电气石、红电气石（Rubellite）、蓝电气石（Indicolite）、西瓜电气石（外粉内绿）都是同一个矿物的不同成分环带。柱面纵纹是肉眼鉴定的关键。",
      where: "巴西 Minas Gerais、阿富汗 Nuristan、美国加州 Pala 与缅因州；国内新疆、云南也有。",
      hard: "7–7.5（可以做首饰）",
      spot: "柱面强纵纹 + 球面三角形横截面 + 二色性。",
    },
    habits: [
      {
        id: "prismatic", zh: "柱状（强纵纹）", en: "Prismatic",
        forms: [
          { hkl: [1, 0, 0], k: 1, idx: "{10-10}", zh: "三方柱（主柱面）", en: "Prism" },
          { hkl: [1, 1, 0], k: 1.05, idx: "{11-20}", zh: "三方柱（棱柱面）", en: "Prism" },
          { hkl: [1, 0, 1], k: 1.45, idx: "{10-11}", zh: "三方双锥（终端）", en: "Pyramid" },
          { hkl: [0, 1, 1], k: 1.5, idx: "{01-11}", zh: "三方双锥（终端）", en: "Pyramid" },
          { hkl: [0, 0, 1], k: 0.55, idx: "{0001}", zh: "底面", en: "Pedion" },
        ],
      },
    ],
  },
  {
    id: "apophyllite",
    photo: { "file": "apophyllite.jpg", "caption": "鱼眼石晶簇，湖北大冶冯家山（Robert M. Lavinsky）", "credit": "Robert M. Lavinsky", "license": "CC BY-SA 3.0", "url": "https://commons.wikimedia.org/wiki/File:Apophyllite-65547.jpg" },
  defColor: "#dcebe4",
  luster: "glass", transp: "clear", inclusion: "none",      // 玻璃光泽（珍珠光泽底面）；宝石级透明
    zh: "鱼眼石", en: "Apophyllite", formula: "KCa₄Si₈O₂₀(F,OH)·8H₂O",
    system: "tetragonal", pointGroup: "4/mmm",
    confidence: "high", source: "a = 8.988、c = 15.796 Å（Dana）",
    cell: { a: 8.988, b: 8.988, c: 15.796, alpha: 90, beta: 90, gamma: 90 },
    cellText: "a = 8.988 Å，c = 15.796 Å，α = β = γ = 90°",
    colors: [
      { zh: "无色", en: "Colorless", hex: "#dcebe4" },
      { zh: "绿", en: "Green", hex: "#8fce9e" },
      { zh: "白", en: "White", hex: "#eceae2" },
    ],
    intro: {
      zh: "四方晶系的沸石伴生矿物：{100} 方柱 + {001} 底面 + {111} 锥面，正方外形一眼可认。印度浦那玄武岩的晶洞产出世界最佳的鱼眼石——大、透、还带柔和的绿。",
      en: "The classic zeolite-companion tetragonal mineral: square {100} prism, {001} pinacoid and {111} pyramid. Pune, India produces the world's finest — big, clear, softly green.",
    },
    about: {
      zh: "名字来自希腊语「叶子剥落」——加热时会一片片剥开。含结构水，火烤会变浑。印度德干玄武岩的晶洞里，鱼眼石与沸石、葡萄石共生，是标本市场最常见的精品来源。",
      where: "印度浦那（Deccan 玄武岩晶洞，世界最佳）、巴西、墨西哥；国内也有产出。",
      hard: "4.5–5（质脆怕热）",
      spot: "正方形横截面 + 一组完全解理 + 玻璃光泽偏珍珠。",
    },
    habits: [
      {
        id: "tabular", zh: "方柱板状", en: "Tabular",
        forms: [
          { hkl: [1, 0, 0], k: 1, idx: "{100}", zh: "四方柱", en: "Prism" },
          { hkl: [0, 0, 1], k: 0.55, idx: "{001}", zh: "底面", en: "Pinacoid" },
          { hkl: [1, 1, 1], k: 1.3, idx: "{111}", zh: "四方双锥", en: "Bipyramid" },
        ],
      },
      {
        id: "bipyramidal", zh: "锥柱状", en: "Bipyramidal",
        forms: [
          { hkl: [1, 0, 0], k: 1, idx: "{100}", zh: "四方柱", en: "Prism" },
          { hkl: [0, 0, 1], k: 1.1, idx: "{001}", zh: "底面", en: "Pinacoid" },
          { hkl: [1, 1, 1], k: 1.15, idx: "{111}", zh: "四方双锥", en: "Bipyramid" },
          { hkl: [1, 0, 2], k: 1.6, idx: "{102}", zh: "四方双锥（缓锥面）", en: "Bipyramid" },
        ],
      },
    ],
  },
  {
    id: "apatite",
    photo: { "file": "apatite.jpg", "caption": "紫色磷灰石与菱铁矿，葡萄牙 Panasqueira（Thomas Spann）", "credit": "Thomas Spann", "license": "CC BY 2.0", "url": "https://commons.wikimedia.org/wiki/File:Apatite_on_Siderite_(13156440584).jpg" },
  defColor: "#8fbf9f",
  luster: "glass", transp: "transl", inclusion: "none",     // 玻璃光泽；宝石级透明少见
    zh: "磷灰石", en: "Apatite", formula: "Ca₅(PO₄)₃F",
    system: "hexagonal", pointGroup: "6/m",
    confidence: "high", source: "a = 9.367、c = 6.884 Å（fluorapatite，Dana）",
    cell: { a: 9.367, b: 9.367, c: 6.884, alpha: 90, beta: 90, gamma: 120 },
    cellText: "a = 9.367 Å，c = 6.884 Å，α = β = 90°，γ = 120°（氟磷灰石）",
    colors: [
      { zh: "绿", en: "Green", hex: "#8fbf9f" },
      { zh: "蓝", en: "Blue", hex: "#7fa8c8" },
      { zh: "紫", en: "Purple", hex: "#a58cc0" },
    ],
    intro: {
      zh: "六方晶系 6/m 点群：六方柱 + 平坦底面 + 缓双锥，组合出来的晶体像一颗颗「糖果」。名字来自希腊语「欺骗」——它长得像好几种更贵的宝石。",
      en: "Hexagonal 6/m: hexagonal prisms with flat pinacoids and gentle pyramids — crystals like little candies. The name is Greek for 'deceit': it mimics several pricier gems.",
    },
    about: {
      zh: "你的牙釉质就是羟基磷灰石——这矿物和人体缘分不浅。莫氏 5 恰好在「指甲与小刀之间」，是硬度计的中坚。墨西哥杜兰戈的无色双锥晶体与巴伐利亚的糖果绿柱体都是收藏经典。",
      where: "墨西哥 Durango（大双锥）、德国 Bavaria（糖果绿柱状）、加拿大 Ontario；国内湖北、河南也有。",
      hard: "5（硬度计 4 与 6 之间的标尺）",
      spot: "六方柱 + 平坦底面 + 玻璃光泽；晶体常像被拉长的糖果。",
    },
    habits: [
      {
        id: "prismatic", zh: "柱状（糖果型）", en: "Prismatic",
        forms: [
          { hkl: [1, 0, 0], k: 1, idx: "{10-10}", zh: "六方柱", en: "Prism" },
          { hkl: [0, 0, 1], k: 0.55, idx: "{0001}", zh: "底面", en: "Pinacoid" },
          { hkl: [1, 0, 1], k: 1.35, idx: "{10-11}", zh: "六方双锥", en: "Pyramid" },
        ],
      },
      {
        id: "bipyramidal", zh: "双锥状（Durango 型）", en: "Bipyramidal",
        forms: [
          { hkl: [1, 0, 0], k: 1, idx: "{10-10}", zh: "六方柱（短）", en: "Prism" },
          { hkl: [0, 0, 1], k: 0.35, idx: "{0001}", zh: "底面", en: "Pinacoid" },
          { hkl: [1, 0, 1], k: 1.15, idx: "{10-11}", zh: "六方双锥（主锥面）", en: "Pyramid" },
          { hkl: [1, 0, 2], k: 1.5, idx: "{10-12}", zh: "六方双锥（缓锥面）", en: "Pyramid" },
        ],
      },
    ],
  },
  {
    id: "spinel",
    photo: { "file": "spinel.jpg", "caption": "红色尖晶石八面体，巴基斯坦 Aliabad（Dguendel）", "credit": "Dguendel", "license": "CC BY 4.0", "url": "https://commons.wikimedia.org/wiki/File:Freiberg,_Terra_mineralia,_Spinell.JPG" },
  defColor: "#c8444c",
  luster: "glass", transp: "transl", inclusion: "none",     // 玻璃光泽；透明宝石级八面体常见
    zh: "尖晶石", en: "Spinel", formula: "MgAl₂O₄",
    system: "cubic", pointGroup: "m-3m",
    confidence: "high", source: "a = 8.083 Å（Dana, MgAl₂O₄）",
    cell: { a: 8.083, b: 8.083, c: 8.083, alpha: 90, beta: 90, gamma: 90 },
    cellText: "a = b = c = 8.083 Å，α = β = γ = 90°（尖晶石族）",
    colors: [
      { zh: "红", en: "Red", hex: "#c8444c" },
      { zh: "蓝", en: "Blue", hex: "#4a6fb8" },
      { zh: "粉", en: "Pink", hex: "#d98a94" },
      { zh: "黑", en: "Black", hex: "#3a3a3e" },
    ],
    intro: {
      zh: "尖晶石族的代表，立方晶系八面体是它的招牌。红尖晶石自古被误当红宝石（英国王室的两颗「黑太子红宝石」与「帖木儿红宝石」其实都是尖晶石）。{111} 面接触双晶极常见，就叫「尖晶石律」——尖晶石是这一双晶律的命名矿物。",
      en: "The namesake of the spinel group: cubic octahedra, red spinels long mistaken for ruby (the Black Prince's Ruby and Timur Ruby are spinels). {111} contact twins are so common the law is named after this mineral.",
    },
    about: {
      zh: "镁铝氧化物，变质岩与大理岩中与白云石、镁质矽卡岩共生。硬度 8、无双解理、颜色丰富，是宝石学界近年最大赢家——缅甸抹谷的「绝地武士」霓红尖晶石价格一路飙升。",
      where: "缅甸抹谷（Mogok，绝地武士尖晶石）、越南陆安（Luc Yen，钴蓝尖晶石）；国内云南、江苏的接触带大理岩。",
      hard: "8（小刀划不动，略软于刚玉）",
      spot: "八面体 + {111} 接触双晶 + 玻璃光泽；红色品种在强光下荧光感十足。",
    },
    habits: [
      { id: "octahedron", zh: "八面体", en: "Octahedron", forms: [{ hkl: [1, 1, 1], k: 1, idx: "{111}", zh: "八面体", en: "Octahedron" }] },
      {   // 尖晶石律：{111} 面双晶——尖晶石是命名矿物
        id: "spinel-twin", zh: "尖晶石律双晶", en: "Spinel-law twin",
        note: "尖晶石律的命名矿物：{111} 面双晶——八面体沿 {111} 成分面切成两半，前半绕 [111] 法线转 180° 拼回（切转模型）：晶尖被成分面截掉，接缝呈锯齿状凹入棱，拼合体常呈扁平三角形板状。尖晶石、磁铁矿等尖晶石族矿物极常见。",
        twin: { mode: "axis", axis: [1, 1, 1], angle: 180, halfTwin: true,
          demo: {
            names: ["单体 A", "单体 B", "切转视图", "尖晶石律"],
            steps: [
              "单体 A：尖晶石八面体 {111}——尖晶石律双晶的第一个个体",
              "单体 B：绕 [111] 法线旋转 180°——与 A 相差 60° 取向",
              "切转视图——两完整体半透明叠置：成分面切开、前半转 180° 拼回",
              "尖晶石律双晶：晶尖被 {111} 成分面截掉——尖晶石是这条双晶律的命名矿物",
            ],
          } },
        forms: [
          { hkl: [1, 1, 1], k: 1, idx: "{111}", zh: "八面体", en: "Octahedron" },
        ],
      },
    ],
  },
];
