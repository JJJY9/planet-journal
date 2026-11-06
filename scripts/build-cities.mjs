// 生成每个国家的全部城市（GeoNames cities15000）+ 中文名 + 精选地标
// 城市不设数量上限：运行时按屏幕空间做避让布局，能放多少放多少。
// 记录格式（紧凑数组，节省主包体积）：
//   [经度, 纬度, 显示名]
//   [经度, 纬度, 显示名, 地标名, 地标类型]
// 数组顺序即展示优先级：首都、精选地标城市、其余按人口降序。
// 通用地标类型由 scene.js 按名称哈希决定，不写进数据。
// 数据来源：GeoNames cities15000（CC BY 4.0，https://www.geonames.org/）
// 准备：下载 https://download.geonames.org/export/dump/cities15000.zip 并解压到 .tmp/geonames/
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const OpenCC = require('opencc-js');
const iso = require('i18n-iso-countries');
const WORLD = require('../miniprogram/data/world.js');

const converter = OpenCC.Converter({ from: 't', to: 'cn' });
const jpConverter = OpenCC.Converter({ from: 'jp', to: 'cn' });
const worldIds = new Set(WORLD.map((c) => c.id));

function norm(name) {
  return String(name)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
}

// [中文名, 地标名, 地标类型]
const CURATED = {
  'CN:beijing': ['北京', '故宫', 'palace'],
  'CN:luoyang': ['洛阳', '龙门石窟', 'cave'],
  'CN:huangshan': ['黄山', '迎客松', 'pine'],
  'CN:shanghai': ['上海', '东方明珠', 'tower'],
  'CN:guangzhou': ['广州', '广州塔', 'tower'],
  'CN:shenzhen': ['深圳', '平安金融中心', 'skyscraper'],
  'CN:chengdu': ['成都', '天府熊猫塔', 'tower'],
  'CN:chongqing': ['重庆', '洪崖洞', 'pagoda'],
  'CN:hangzhou': ['杭州', '雷峰塔', 'pagoda'],
  'CN:wuhan': ['武汉', '黄鹤楼', 'pagoda'],
  'CN:xian': ['西安', '大雁塔', 'pagoda'],
  'CN:nanjing': ['南京', '中山陵', 'palace'],
  'CN:tianjin': ['天津', '天津之眼', 'tower'],
  'CN:suzhou': ['苏州', '东方之门', 'arch'],
  'CN:harbin': ['哈尔滨', '圣索菲亚大教堂', 'dome'],
  'CN:shenyang': ['沈阳', '沈阳故宫', 'palace'],
  'CN:dalian': ['大连', '大连贝壳博物馆', 'dome'],
  'CN:jinan': ['济南', '济南绿地普利中心', 'skyscraper'],
  'CN:weifang': ['潍坊', '世界风筝博物馆', 'modern'],
  'CN:hefei': ['合肥', '合肥大剧院', 'opera'],
  'CN:dongguan': ['东莞', '玉兰大剧院', 'opera'],
  'JP:tokyo': ['东京', '东京塔', 'tower'],
  'JP:osaka': ['大阪', '大阪城', 'castle'],
  'JP:kyoto': ['京都', '清水寺', 'pagoda'],
  'JP:yokohama': ['横滨', '港未来21', 'skyscraper'],
  'JP:nagoya': ['名古屋', '名古屋城', 'castle'],
  'JP:sapporo': ['札幌', '札幌电视塔', 'tower'],
  'JP:fukuoka': ['福冈', '福冈塔', 'tower'],
  'JP:kobe': ['神户', '神户港塔', 'tower'],
  'JP:hiroshima': ['广岛', '原爆圆顶馆', 'dome'],
  'JP:sendai': ['仙台', '仙台城', 'castle'],
  'JP:kitakyushu': ['北九州', '小仓城', 'castle'],
  'JP:niigata': ['新潟', '万代桥', 'bridge'],
  'FR:paris': ['巴黎', '埃菲尔铁塔', 'tower'],
  'FR:marseille': ['马赛', '马赛圣母院', 'dome'],
  'FR:lyon': ['里昂', '富维耶圣母院', 'dome'],
  'FR:toulouse': ['图卢兹', '圣塞尔南教堂', 'dome'],
  'FR:nice': ['尼斯', '马塞纳广场', 'generic'],
  'FR:bordeaux': ['波尔多', '圣安德烈大教堂', 'dome'],
  'FR:nantes': ['南特', '南特城堡', 'castle'],
  'FR:lille': ['里尔', '里尔老证券交易所', 'palace'],
  'FR:montpellier': ['蒙彼利埃', '喜剧广场', 'generic'],
  'FR:strasbourg': ['斯特拉斯堡', '斯特拉斯堡大教堂', 'dome'],
  'FR:rennes': ['雷恩', '雷恩大教堂', 'dome'],
  'FR:reims': ['兰斯', '兰斯大教堂', 'dome'],
  'IT:rome': ['罗马', '斗兽场', 'colosseum'],
  'IT:milan': ['米兰', '米兰大教堂', 'dome'],
  'IT:venice': ['威尼斯', '圣马可大教堂', 'dome'],
  'IT:florence': ['佛罗伦萨', '圣母百花大教堂', 'dome'],
  'IT:pisa': ['比萨', '比萨斜塔', 'tower'],
  'IT:naples': ['那不勒斯', '新堡', 'castle'],
  'IT:turin': ['都灵', '安托内利尖塔', 'tower'],
  'IT:bologna': ['博洛尼亚', '博洛尼亚双塔', 'tower'],
  'IS:reykjavik': ['雷克雅未克', '哈尔格林姆教堂', 'dome'],
  'IS:akureyri': ['阿克雷里', '阿克雷里教堂', 'dome'],
  'AU:sydney': ['悉尼', '悉尼歌剧院', 'opera'],
  'AU:melbourne': ['墨尔本', '弗林德斯街车站', 'clocktower'],
  'AU:brisbane': ['布里斯班', '布里斯班市政厅', 'clocktower'],
  'AU:perth': ['珀斯', '天鹅钟塔', 'tower'],
  'AU:adelaide': ['阿德莱德', '圣彼得大教堂', 'dome'],
  'AU:canberra': ['堪培拉', '澳大利亚国会大厦', 'dome'],
  'AU:goldcoast': ['黄金海岸', 'Q1大厦', 'skyscraper'],
  'AU:newcastle': ['纽卡斯尔', '纽卡斯尔灯塔', 'tower'],
  'AU:sunshinecoast': ['阳光海岸', '阳光海岸海滩', 'generic'],
  'AU:centralcoast': ['中央海岸', '中央海岸灯塔', 'tower'],
  'US:newyorkcity': ['纽约', '自由女神像', 'statue'],
  'US:washington': ['华盛顿', '美国国会大厦', 'dome'],
  'US:losangeles': ['洛杉矶', '洛杉矶市政厅', 'tower'],
  'US:sanfrancisco': ['旧金山', '金门大桥', 'bridge'],
  'US:chicago': ['芝加哥', '威利斯大厦', 'skyscraper'],
  'US:seattle': ['西雅图', '太空针塔', 'tower'],
  'US:boston': ['波士顿', '老北教堂', 'tower'],
  'US:lasvegas': ['拉斯维加斯', '欢迎招牌', 'sign'],
  'US:miami': ['迈阿密', '自由塔', 'tower'],
  'US:houston': ['休斯敦', '休斯敦市政厅', 'dome'],
  'GB:london': ['伦敦', '大本钟', 'clocktower'],
  'GB:edinburgh': ['爱丁堡', '爱丁堡城堡', 'castle'],
  'GB:manchester': ['曼彻斯特', '曼彻斯特市政厅', 'clocktower'],
  'GB:liverpool': ['利物浦', '利物浦大教堂', 'dome'],
  'GB:glasgow': ['格拉斯哥', '格拉斯哥大教堂', 'dome'],
  'GB:oxford': ['牛津', '基督堂学院', 'palace'],
  'GB:cambridge': ['剑桥', '国王学院', 'palace'],
  'GB:birmingham': ['伯明翰', '伯明翰市政厅', 'dome'],
  'ES:madrid': ['马德里', '马德里王宫', 'palace'],
  'ES:barcelona': ['巴塞罗那', '圣家堂', 'dome'],
  'ES:sevilla': ['塞维利亚', '吉拉尔达塔', 'tower'],
  'ES:granada': ['格拉纳达', '阿尔罕布拉宫', 'palace'],
  'ES:valencia': ['瓦伦西亚', '艺术科学城', 'opera'],
  'ES:bilbao': ['毕尔巴鄂', '古根海姆博物馆', 'modern'],
  'ES:malaga': ['马拉加', '马拉加主教座堂', 'dome'],
  'ES:zaragoza': ['萨拉戈萨', '皮拉尔圣母圣殿', 'dome'],
  'TH:bangkok': ['曼谷', '大皇宫', 'palace'],
  'TH:chiangmai': ['清迈', '双龙寺', 'pagoda'],
  'TH:phuket': ['普吉', '普吉大佛', 'statue'],
  'TH:pattaya': ['芭提雅', '真理寺', 'pagoda'],
  'TH:phranakhonsiayutthaya': ['大城', '玛哈泰寺', 'pagoda'],
  'TH:sukhothai': ['素可泰', '素可泰历史公园', 'pagoda'],
  'TH:chiangrai': ['清莱', '白庙', 'pagoda'],
  'TH:hatyai': ['合艾', '合艾市政厅', 'clocktower'],
  'DE:berlin': ['柏林', '勃兰登堡门', 'arch'],
  'DE:munich': ['慕尼黑', '玛利亚广场', 'clocktower'],
  'NL:amsterdam': ['阿姆斯特丹', '国立博物馆', 'palace'],
  'BE:brussels': ['布鲁塞尔', '原子塔', 'tower'],
  'AT:vienna': ['维也纳', '美泉宫', 'palace'],
  'CZ:prague': ['布拉格', '查理大桥', 'bridge'],
  'HU:budapest': ['布达佩斯', '匈牙利国会大厦', 'dome'],
  'RU:moscow': ['莫斯科', '圣瓦西里大教堂', 'dome'],
  'RU:saintpetersburg': ['圣彼得堡', '冬宫', 'palace'],
  'TR:istanbul': ['伊斯坦布尔', '圣索菲亚大教堂', 'dome'],
  'AE:dubai': ['迪拜', '哈利法塔', 'skyscraper'],
  'KR:seoul': ['首尔', '景福宫', 'palace'],
  'IN:newdelhi': ['新德里', '印度门', 'arch'],
  'IN:mumbai': ['孟买', '印度门', 'arch'],
  'EG:cairo': ['开罗', '吉萨金字塔', 'pyramid'],
  'BR:riodejaneiro': ['里约热内卢', '基督像', 'statue'],
  'AR:buenosaires': ['布宜诺斯艾利斯', '方尖碑', 'obelisk'],
  'MX:mexicocity': ['墨西哥城', '天使独立纪念碑', 'obelisk'],
  'CA:toronto': ['多伦多', 'CN塔', 'tower'],
  'CA:vancouver': ['温哥华', '加拿大广场', 'opera'],
  'NZ:auckland': ['奥克兰', '天空塔', 'tower'],
  'NZ:wellington': ['惠灵顿', '蜂巢国会大厦', 'dome'],
  'ZA:capetown': ['开普敦', '好望堡', 'castle'],
  'KE:nairobi': ['内罗毕', '肯雅塔国际会议中心', 'tower'],
  'MA:casablanca': ['卡萨布兰卡', '哈桑二世清真寺', 'dome'],
  'GR:athens': ['雅典', '帕特农神庙', 'temple'],
  'PT:lisbon': ['里斯本', '贝伦塔', 'tower'],
  'PT:porto': ['波尔图', '路易一世大桥', 'bridge'],
  'DK:copenhagen': ['哥本哈根', '小美人鱼雕像', 'statue'],
  'SE:stockholm': ['斯德哥尔摩', '斯德哥尔摩市政厅', 'tower'],
  'NO:oslo': ['奥斯陆', '奥斯陆歌剧院', 'opera'],
  'FI:helsinki': ['赫尔辛基', '赫尔辛基大教堂', 'dome'],
  'CH:zurich': ['苏黎世', '苏黎世大教堂', 'dome'],
  'CH:geneva': ['日内瓦', '大喷泉', 'generic'],
  'CH:luzern': ['卢塞恩', '卡佩尔廊桥', 'bridge'],
  'CH:sanktgallen': ['圣加仑', '圣加仑修道院', 'dome'],
  'PL:warsaw': ['华沙', '文化科学宫', 'skyscraper'],
  'RO:bucharest': ['布加勒斯特', '议会宫', 'palace'],
  'BG:sofia': ['索菲亚', '亚历山大·涅夫斯基大教堂', 'dome'],
  'UA:kyiv': ['基辅', '圣索菲亚大教堂', 'dome'],
  'EE:tallinn': ['塔林', '亚历山大·涅夫斯基主教座堂', 'dome'],
  'IE:dublin': ['都柏林', '都柏林城堡', 'castle'],
  'GB:belfast': ['贝尔法斯特', '贝尔法斯特市政厅', 'clocktower'],
  'CA:ottawa': ['渥太华', '国会山', 'dome'],
  'CA:montreal': ['蒙特利尔', '圣母圣殿', 'dome'],
  'CA:quebec': ['魁北克城', '芳堤娜城堡', 'castle'],
  'CA:calgary': ['卡尔加里', '卡尔加里塔', 'tower'],
  'US:philadelphia': ['费城', '独立厅', 'palace'],
  'US:phoenix': ['凤凰城', '亚利桑那州议会大厦', 'dome'],
  'US:denver': ['丹佛', '科罗拉多州议会大厦', 'dome'],
  'US:dallas': ['达拉斯', '重逢塔', 'tower'],
  'US:austin': ['奥斯汀', '德克萨斯州议会大厦', 'dome'],
  'US:sandiego': ['圣迭戈', '巴尔博亚公园', 'generic'],
  'US:honolulu': ['檀香山', '伊奥拉尼王宫', 'palace'],
  'DE:hamburg': ['汉堡', '易北爱乐音乐厅', 'modern'],
  'DE:frankfurtammain': ['法兰克福', '法兰克福大教堂', 'dome'],
  'DE:koln': ['科隆', '科隆大教堂', 'dome'],
  'DE:stuttgart': ['斯图加特', '斯图加特市立图书馆', 'modern'],
  'DE:dusseldorf': ['杜塞尔多夫', '莱茵塔', 'tower'],
  'DE:dresden': ['德累斯顿', '圣母教堂', 'dome'],
  'DE:leipzig': ['莱比锡', '圣托马斯教堂', 'dome'],
  'DE:nuremberg': ['纽伦堡', '纽伦堡城堡', 'castle'],
  'DE:hannover': ['汉诺威', '新市政厅', 'palace'],
  'DE:bremen': ['不来梅', '不来梅市政厅', 'palace'],
  'JP:narashi': ['奈良', '东大寺', 'temple'],
  'JP:nagasaki': ['长崎', '大浦天主堂', 'dome'],
  'JP:kanazawa': ['金泽', '兼六园', 'generic'],
  'JP:matsuyama': ['松山', '松山城', 'castle'],
  'JP:kumamoto': ['熊本', '熊本城', 'castle'],
  'JP:hakodate': ['函馆', '五棱郭', 'castle'],
  'JP:nikko': ['日光', '东照宫', 'temple'],
  'JP:takamatsu': ['高松', '栗林公园', 'generic'],
  'CN:xiamen': ['厦门', '鼓浪屿', 'dome'],
  'CN:qingdao': ['青岛', '栈桥', 'bridge'],
  'CN:zhengzhou': ['郑州', '二七纪念塔', 'tower'],
  'CN:kunming': ['昆明', '金马碧鸡坊', 'arch'],
  'CN:nanning': ['南宁', '南宁国际会展中心', 'modern'],
  'CN:guiyang': ['贵阳', '甲秀楼', 'pagoda'],
  'CN:lanzhou': ['兰州', '中山桥', 'bridge'],
  'CN:hohhot': ['呼和浩特', '大召寺', 'temple'],
  'CN:urumqi': ['乌鲁木齐', '新疆国际大巴扎', 'tower'],
  'CN:lhasa': ['拉萨', '布达拉宫', 'palace'],
  'CN:xining': ['西宁', '塔尔寺', 'temple'],
  'CN:yinchuan': ['银川', '西夏王陵', 'pyramid'],
  'CN:taiyuan': ['太原', '晋祠', 'temple'],
  'CN:shijiazhuang': ['石家庄', '赵州桥', 'bridge'],
  'CN:changchun': ['长春', '伪满皇宫', 'palace'],
  'CN:sanya': ['三亚', '天涯海角', 'statue'],
  'CN:haikou': ['海口', '骑楼老街', 'arch'],
  'CN:lijiang': ['丽江', '丽江古城大水车', 'generic'],
  'CN:dali': ['大理', '崇圣寺三塔', 'pagoda'],
  'CN:guilin': ['桂林', '象鼻山', 'generic'],
  'CN:dunhuang': ['敦煌', '莫高窟', 'temple'],
  'CN:zhangjiajie': ['张家界', '天门山', 'arch'],
  'US:neworleans': ['新奥尔良', '圣路易斯大教堂', 'dome'],
  'US:nashville': ['纳什维尔', '帕特农神庙', 'temple'],
  'US:portland': ['波特兰', '皮托克大厦', 'palace'],
  'US:sanantonio': ['圣安东尼奥', '阿拉莫', 'palace'],
  'US:orlando': ['奥兰多', '灰姑娘城堡', 'castle'],
  'US:detroit': ['底特律', '文艺复兴中心', 'skyscraper'],
  'US:minneapolis': ['明尼阿波利斯', '美国银行体育场', 'modern'],
  'US:sacramento': ['萨克拉门托', '加州议会大厦', 'dome'],
  'CA:edmonton': ['埃德蒙顿', '穆塔特温室', 'dome'],
  'CA:winnipeg': ['温尼伯', '加拿大人权博物馆', 'modern'],
  'CA:halifax': ['哈利法克斯', '哈利法克斯城堡', 'castle'],
  'AU:cairns': ['凯恩斯', '大堡礁', 'generic'],
  'AU:hobart': ['霍巴特', '萨拉曼卡广场', 'generic'],
  'AU:darwin': ['达尔文', '达尔文港', 'generic'],
  'KR:busan': ['釜山', '广安大桥', 'bridge'],
  'MY:kualalumpur': ['吉隆坡', '双子塔', 'skyscraper'],
  'ID:jakarta': ['雅加达', '国家纪念塔', 'obelisk'],
  'PH:manila': ['马尼拉', '黎刹公园', 'generic'],
  'VN:hanoi': ['河内', '还剑湖', 'generic'],
  'VN:hochiminhcity': ['胡志明市', '西贡圣母大教堂', 'dome'],
  'IN:bengaluru': ['班加罗尔', '议会大厦', 'palace'],
  'IN:kolkata': ['加尔各答', '维多利亚纪念堂', 'dome'],
  'AE:abudhabi': ['阿布扎比', '谢赫扎耶德大清真寺', 'dome'],
  'SA:riyadh': ['利雅得', '王国中心', 'skyscraper'],
  'TR:ankara': ['安卡拉', '阿塔图尔克陵墓', 'palace'],
  'IL:jerusalem': ['耶路撒冷', '圆顶清真寺', 'dome'],
  'JO:amman': ['安曼', '罗马剧场', 'colosseum'],
  'LK:colombo': ['科伦坡', '莲花塔', 'tower'],
  'NZ:christchurch': ['基督城', '纸板大教堂', 'modern'],
  'CL:santiago': ['圣地亚哥', '圣母山', 'generic'],
  'PE:lima': ['利马', '圣弗朗西斯科修道院', 'dome'],
  'CO:bogota': ['波哥大', '蒙塞拉特山', 'generic'],
  'BR:saopaulo': ['圣保罗', '圣保罗大教堂', 'dome'],
  'BR:brasilia': ['巴西利亚', '巴西利亚大教堂', 'dome'],
  'MX:guadalajara': ['瓜达拉哈拉', '瓜达拉哈拉大教堂', 'dome'],
  'CU:havana': ['哈瓦那', '哈瓦那大教堂', 'dome'],
  'ZA:johannesburg': ['约翰内斯堡', '宪法山', 'modern'],
  'NG:lagos': ['拉各斯', '莱基立交桥', 'bridge'],
  'ET:addisababa': ['亚的斯亚贝巴', '非洲联盟总部', 'modern'],
  'MA:marrakesh': ['马拉喀什', '库图比亚清真寺', 'dome'],
  'TN:tunis': ['突尼斯', '突尼斯麦地那', 'dome'],
  'RU:novosibirsk': ['新西伯利亚', '新西伯利亚歌剧芭蕾舞剧院', 'opera'],
  'RU:yekaterinburg': ['叶卡捷琳堡', '滴血救世主教堂', 'dome'],
  'RU:kazan': ['喀山', '库尔沙里夫清真寺', 'dome'],
  'UA:odesa': ['敖德萨', '敖德萨歌剧院', 'opera'],
  'RO:clujnapoca': ['克卢日-纳波卡', '圣米迦勒教堂', 'dome'],
  'HR:zagreb': ['萨格勒布', '萨格勒布大教堂', 'dome'],
  'SI:ljubljana': ['卢布尔雅那', '卢布尔雅那城堡', 'castle'],
  'SK:bratislava': ['布拉迪斯拉发', '布拉迪斯拉发城堡', 'castle'],
  'RS:belgrade': ['贝尔格莱德', '贝尔格莱德要塞', 'castle'],
  'BA:sarajevo': ['萨拉热窝', '塞比利喷泉', 'generic'],
  'MK:skopje': ['斯科普里', '石桥', 'bridge'],
  'AL:tirana': ['地拉那', '斯坎德培广场', 'generic'],
  'MD:chisinau': ['基希讷乌', '斯特凡大公纪念碑', 'statue'],
  'BY:minsk': ['明斯克', '白俄罗斯国家图书馆', 'modern'],
  'LV:riga': ['里加', '黑头宫', 'palace'],
  'LT:vilnius': ['维尔纽斯', '格迪米纳斯塔', 'tower'],
  'LU:luxembourg': ['卢森堡市', '大公宫', 'palace'],
  'KZ:astana': ['阿斯塔纳', '巴伊杰列克观景塔', 'tower'],
  'UZ:tashkent': ['塔什干', '哈兹拉提伊玛目建筑群', 'dome'],
  'KG:bishkek': ['比什凯克', '阿拉套广场', 'generic'],
  'TJ:dushanbe': ['杜尚别', '杜尚别旗杆', 'obelisk'],
  'TM:ashgabat': ['阿什哈巴德', '中立纪念碑', 'arch'],
  'AZ:baku': ['巴库', '火焰塔', 'skyscraper'],
  'AM:yerevan': ['埃里温', '埃里温阶梯', 'arch'],
  'GE:tbilisi': ['第比利斯', '纳里卡拉要塞', 'castle'],
  'AF:kabul': ['喀布尔', '巴布尔花园', 'generic'],
  'PK:islamabad': ['伊斯兰堡', '费萨尔清真寺', 'dome'],
  'BD:dhaka': ['达卡', '国民议会大厦', 'modern'],
  'NP:kathmandu': ['加德满都', '博达哈大佛塔', 'dome'],
  'BT:thimphu': ['廷布', '扎西却宗', 'palace'],
  'KH:phnompenh': ['金边', '金边王宫', 'palace'],
  'LA:vientiane': ['万象', '塔銮', 'pagoda'],
  'BN:bandarseribegawan': ['斯里巴加湾市', '苏丹奥马尔阿里赛义夫丁清真寺', 'dome'],
  'TL:dili': ['帝力', '帝力基督像', 'statue'],
  'GH:accra': ['阿克拉', '独立拱门', 'arch'],
  'CI:abidjan': ['阿比让', '圣保罗大教堂', 'dome'],
  'SN:dakar': ['达喀尔', '非洲复兴纪念碑', 'statue'],
  'ML:bamako': ['巴马科', '马里国家博物馆', 'modern'],
  'BF:ouagadougou': ['瓦加杜古', '民族英雄纪念碑', 'obelisk'],
  'NE:niamey': ['尼亚美', '尼亚美大清真寺', 'dome'],
  'NG:abuja': ['阿布贾', '阿布贾国家清真寺', 'dome'],
  'CD:kinshasa': ['金沙萨', '利梅特塔', 'tower'],
  'CG:brazzaville': ['布拉柴维尔', '圣玛丽大教堂', 'dome'],
  'AO:luanda': ['罗安达', '圣米格尔要塞', 'castle'],
  'ZM:lusaka': ['卢萨卡', '自由雕像', 'statue'],
  'ZW:harare': ['哈拉雷', '英雄广场', 'generic'],
  'MZ:maputo': ['马普托', '马普托主教座堂', 'dome'],
  'BW:gaborone': ['哈博罗内', '三酋长纪念碑', 'statue'],
  'NA:windhoek': ['温得和克', '基督教堂', 'dome'],
  'MG:antananarivo': ['塔那那利佛', '女王宫', 'palace'],
  'TZ:daressalaam': ['达累斯萨拉姆', '阿斯卡里纪念碑', 'statue'],
  'UG:kampala': ['坎帕拉', '卡苏比王陵', 'dome'],
  'RW:kigali': ['基加利', '基加利会议中心', 'modern'],
  'SD:khartoum': ['喀土穆', '尼罗河大桥', 'bridge'],
  'DZ:algiers': ['阿尔及尔', '烈士纪念碑', 'arch'],
  'LY:tripoli': ['的黎波里', '红堡', 'castle'],
  'MA:rabat': ['拉巴特', '哈桑塔', 'tower'],
  'PA:panamacity': ['巴拿马城', '巴拿马运河', 'bridge'],
  'CR:sanjose': ['圣何塞', '国家剧院', 'palace'],
  'NI:managua': ['马那瓜', '马那瓜老教堂', 'dome'],
  'HN:tegucigalpa': ['特古西加尔巴', '国家身份纪念碑', 'obelisk'],
  'SV:sansalvador': ['圣萨尔瓦多', '国家宫', 'palace'],
  'GT:guatemalacity': ['危地马拉城', '国家宫', 'palace'],
  'BZ:belmopan': ['贝尔莫潘', '国民议会大厦', 'modern'],
  'JM:kingston': ['金斯敦', '达文波特宅邸', 'palace'],
  'DO:santodomingo': ['圣多明各', '哥伦布灯塔', 'obelisk'],
  'HT:portauprince': ['太子港', '太子港圣母院', 'dome'],
  'VE:caracas': ['加拉加斯', '美术宫', 'palace'],
  'EC:quito': ['基多', '基多大教堂', 'dome'],
  'BO:lapaz': ['拉巴斯', '穆里略广场', 'palace'],
  'PY:asuncion': ['亚松森', '洛佩斯宫', 'palace'],
  'UY:montevideo': ['蒙得维的亚', '萨尔沃宫', 'tower'],
  'GY:georgetown': ['乔治敦', '圣乔治大教堂', 'dome'],
  'SR:paramaribo': ['帕拉马里博', '圣彼得保罗大教堂', 'dome'],
  'PG:portmoresby': ['莫尔兹比港', '国民议会大厦', 'modern'],
  'FJ:suva': ['苏瓦', '政府大楼', 'palace'],
  'SB:honiara': ['霍尼亚拉', '国民议会大厦', 'modern'],
  'VU:portvila': ['维拉港', '议会大厦', 'modern']
};

function pickZhName(alt, fallback) {
  const tokens = String(alt || '')
    .split(',')
    .filter((t) => /^[一-鿿·]+$/.test(t));
  const simp = [];
  for (const t of tokens) {
    const converted = jpConverter(converter(t));
    if (/^[一-鿿·]+$/.test(converted)) simp.push(converted);
  }
  const stripped = [];
  for (const t of simp) {
    const s = t.replace(/(自治区|自治州|自治县|地区|盟|市|省|区|县|都)$/, '');
    if (s.length >= 2 && s.length <= 6) stripped.push(s);
  }
  // GeoNames 的备用名通常按常用程度排列，优先取第一个（如“乌鲁木齐”而不是历史名“迪化”）
  const pool = [...new Set(stripped.length ? stripped : simp)];
  return pool[0] || fallback;
}

const text = fs.readFileSync('.tmp/geonames/cities15000.txt', 'utf8');
const byCountry = {};
for (const line of text.split('\n')) {
  const c = line.split('\t');
  if (c.length < 19) continue;
  if (c[6] !== 'P') continue;
  const cc = c[8];
  if (!cc || cc.length !== 2) continue;
  const pop = Number(c[14]) || 0;
  const city = {
    name: c[1],
    alt: c[3],
    lat: Number(c[4]),
    lon: Number(c[5]),
    code: c[7],
    cc,
    pop
  };
  (byCountry[cc] || (byCountry[cc] = [])).push(city);
}

const out = {};
const usedCurated = new Set();
let totalCities = 0;
let withLandmark = 0;
let withZh = 0;

for (const cc of Object.keys(byCountry)) {
  const numeric = iso.alpha2ToNumeric(cc);
  if (!numeric) continue;
  const countryId = String(numeric).padStart(3, '0');
  if (!worldIds.has(countryId)) continue;

  const list = byCountry[cc];
  list.sort((a, b) => b.pop - a.pop);
  const capital = list.find((c) => c.code === 'PPLC');
  const ordered = [];
  const seen = new Set();

  function addCity(city) {
    const key = `${cc}:${norm(city.name)}`;
    const curated = CURATED[key];
    const zh = curated ? curated[0] : pickZhName(city.alt, city.name);
    if (!zh || seen.has(zh)) return;
    seen.add(zh);
    const rec = [
      Math.round(city.lon * 1000) / 1000,
      Math.round(city.lat * 1000) / 1000,
      zh
    ];
    if (curated) {
      usedCurated.add(key);
      rec.push(curated[1], curated[2]);
    }
    ordered.push(rec);
  }

  // 首都最先，其次精选地标城市，最后按人口降序；数组顺序就是展示优先级
  if (capital) addCity(capital);
  for (const city of list) {
    if (city !== capital && CURATED[`${cc}:${norm(city.name)}`]) addCity(city);
  }
  for (const city of list) {
    if (city !== capital && !CURATED[`${cc}:${norm(city.name)}`]) addCity(city);
  }

  if (ordered.length) out[countryId] = ordered;
}

for (const id of Object.keys(out)) {
  for (const rec of out[id]) {
    totalCities++;
    if (rec.length >= 5) withLandmark++;
    if (/[一-鿿]/.test(rec[2])) withZh++;
  }
}

const missing = Object.keys(CURATED).filter((k) => !usedCurated.has(k));
const js = 'module.exports=' + JSON.stringify(out) + ';';
fs.writeFileSync(new URL('../miniprogram/packageScene/data/cities.js', import.meta.url), js);
console.log('countries:', Object.keys(out).length);
console.log('cities:', totalCities, '| curated landmarks:', withLandmark, '| zh names:', withZh);
console.log('size KB:', Math.round(js.length / 1024));
console.log('unused curated keys (check naming):', missing.length ? missing.join(', ') : 'none');
for (const id of ['156', '392', '840', '643', '250', '352']) {
  if (out[id]) console.log('count ' + id + ':', out[id].length);
}
console.log('sample 156:', JSON.stringify(out['156'].slice(0, 5)));
console.log('sample 392:', JSON.stringify(out['392'].slice(0, 4)));
