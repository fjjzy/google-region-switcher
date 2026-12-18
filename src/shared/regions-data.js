/**
 * 离线真实格式合规地址生成器
 * 覆盖 10 大预设地区（美国五大免税州、日本、新加坡、香港、台湾、英国、加拿大、澳大利亚、德国、韩国）及自定义地区模板
 */

const FIRST_NAMES_EN = [
  'Alex', 'Jordan', 'Taylor', 'Morgan', 'Casey', 'Riley', 'Avery',
  'Cameron', 'Quinn', 'Parker', 'Liam', 'Noah', 'Ethan', 'Lucas',
  'Mason', 'Chloe', 'Hannah', 'Grace', 'Sophia', 'Maya',
];

const LAST_NAMES_EN = [
  'Miller', 'Anderson', 'Thomas', 'Jackson', 'White', 'Harris', 'Martin',
  'Thompson', 'Clark', 'Lewis', 'Walker', 'Hall', 'Allen', 'Young',
  'King', 'Wright', 'Scott', 'Green', 'Baker', 'Carter',
];

const ADDRESS_POOL = {
  US: {
    OR: [
      { street1: '1240 NW Overton St', street2: 'Apt 412', city: 'Portland', state: 'Oregon', stateCode: 'OR', postalCode: '97209', phone: '503-555-0148' },
      { street1: '735 SW Morrison St', street2: 'Suite 305', city: 'Portland', state: 'Oregon', stateCode: 'OR', postalCode: '97205', phone: '503-555-0192' },
      { street1: '2150 NE Broadway St', street2: 'Unit 204', city: 'Portland', state: 'Oregon', stateCode: 'OR', postalCode: '97232', phone: '503-555-0164' },
      { street1: '4280 SW Cedar Hills Blvd', street2: 'Apt 118', city: 'Beaverton', state: 'Oregon', stateCode: 'OR', postalCode: '97005', phone: '503-555-0173' },
      { street1: '860 E 13th Ave', street2: 'Apt 208', city: 'Eugene', state: 'Oregon', stateCode: 'OR', postalCode: '97401', phone: '541-555-0129' },
      { street1: '315 Commercial St NE', street2: 'Unit 302', city: 'Salem', state: 'Oregon', stateCode: 'OR', postalCode: '97301', phone: '503-555-0185' },
      { street1: '1045 NW Bond St', street2: 'Suite 210', city: 'Bend', state: 'Oregon', stateCode: 'OR', postalCode: '97703', phone: '541-555-0156' },
    ],
    DE: [
      { street1: '802 N Market St', street2: 'Apt 504', city: 'Wilmington', state: 'Delaware', stateCode: 'DE', postalCode: '19801', phone: '302-555-0142' },
      { street1: '120 E Main St', street2: 'Unit 215', city: 'Newark', state: 'Delaware', stateCode: 'DE', postalCode: '19711', phone: '302-555-0188' },
      { street1: '410 S State St', street2: 'Apt 103', city: 'Dover', state: 'Delaware', stateCode: 'DE', postalCode: '19901', phone: '302-555-0137' },
    ],
    MT: [
      { street1: '214 N Higgins Ave', street2: 'Apt 306', city: 'Missoula', state: 'Montana', stateCode: 'MT', postalCode: '59802', phone: '406-555-0149' },
      { street1: '132 E Main St', street2: 'Unit 201', city: 'Bozeman', state: 'Montana', stateCode: 'MT', postalCode: '59715', phone: '406-555-0175' },
      { street1: '325 N Last Chance Gulch', street2: 'Apt 212', city: 'Helena', state: 'Montana', stateCode: 'MT', postalCode: '59601', phone: '406-555-0163' },
    ],
    NH: [
      { street1: '1050 Elm St', street2: 'Apt 402', city: 'Manchester', state: 'New Hampshire', stateCode: 'NH', postalCode: '03101', phone: '603-555-0134' },
      { street1: '165 Main St', street2: 'Unit 308', city: 'Nashua', state: 'New Hampshire', stateCode: 'NH', postalCode: '03060', phone: '603-555-0171' },
      { street1: '52 N Main St', street2: 'Apt 205', city: 'Concord', state: 'New Hampshire', stateCode: 'NH', postalCode: '03301', phone: '603-555-0196' },
    ],
    AK: [
      { street1: '420 W 4th Ave', street2: 'Apt 310', city: 'Anchorage', state: 'Alaska', stateCode: 'AK', postalCode: '99501', phone: '907-555-0145' },
      { street1: '210 Seward St', street2: 'Unit 204', city: 'Juneau', state: 'Alaska', stateCode: 'AK', postalCode: '99801', phone: '907-555-0182' },
    ],
  },
  JP: {
    TOKYO: [
      { street1: '2-24-12 Shibuya', street2: 'Shibuya-ku #402', city: 'Shibuya-ku', state: 'Tokyo', stateCode: 'Tokyo', stateZh: '东京都', postalCode: '150-0002', phone: '03-5555-0142' },
      { street1: '6-10-1 Roppongi', street2: 'Minato-ku #805', city: 'Minato-ku', state: 'Tokyo', stateCode: 'Tokyo', stateZh: '东京都', postalCode: '106-6108', phone: '03-5555-0189' },
      { street1: '3-14-9 Shinjuku', street2: 'Shinjuku-ku #301', city: 'Shinjuku-ku', state: 'Tokyo', stateCode: 'Tokyo', stateZh: '东京都', postalCode: '160-0022', phone: '03-5555-0167' },
    ],
    OSAKA: [
      { street1: '3-1-3 Umeda', street2: 'Kita-ku #508', city: 'Osaka', state: 'Osaka', stateCode: 'Osaka', stateZh: '大阪府', postalCode: '530-0001', phone: '06-5555-0134' },
      { street1: '1-8-16 Namba', street2: 'Chuo-ku #210', city: 'Osaka', state: 'Osaka', stateCode: 'Osaka', stateZh: '大阪府', postalCode: '542-0076', phone: '06-5555-0178' },
    ],
    KANAGAWA: [
      { street1: '2-16-1 Takashima', street2: 'Nishi-ku #604', city: 'Yokohama', state: 'Kanagawa', stateCode: 'Kanagawa', stateZh: '神奈川县', postalCode: '220-0011', phone: '045-555-0153' },
    ],
  },
  SG: {
    SG: [
      { street1: '290 Orchard Rd', street2: '#08-14', city: 'Singapore', state: 'Singapore', stateCode: 'SG', postalCode: '238859', phone: '6555-0148' },
      { street1: '10 Bayfront Ave', street2: '#12-03', city: 'Singapore', state: 'Singapore', stateCode: 'SG', postalCode: '018956', phone: '6555-0172' },
      { street1: '1 HarbourFront Walk', street2: '#05-22', city: 'Singapore', state: 'Singapore', stateCode: 'SG', postalCode: '098585', phone: '6555-0195' },
    ],
  },
  HK: {
    HKI: [
      { street1: '88 Queensway, Admiralty', street2: 'Flat 1204', city: 'Hong Kong', state: 'Hong Kong Island', stateCode: 'HK', stateZh: '香港岛', postalCode: '999077', phone: '2555-0142' },
      { street1: '18 Causeway Bay Rd', street2: 'Room 803', city: 'Hong Kong', state: 'Hong Kong Island', stateCode: 'HK', stateZh: '香港岛', postalCode: '999077', phone: '2555-0186' },
    ],
    KLN: [
      { street1: '100 Nathan Rd, Tsim Sha Tsui', street2: 'Unit 905', city: 'Kowloon', state: 'Kowloon', stateCode: 'HK', stateZh: '九龙', postalCode: '999077', phone: '2355-0164' },
      { street1: '1 Austin Rd West', street2: 'Flat 1502', city: 'Kowloon', state: 'Kowloon', stateCode: 'HK', stateZh: '九龙', postalCode: '999077', phone: '2355-0191' },
    ],
    NT: [
      { street1: '18 Sha Tin Centre St', street2: 'Flat 608', city: 'Sha Tin', state: 'New Territories', stateCode: 'HK', stateZh: '新界', postalCode: '999077', phone: '2655-0129' },
    ],
  },
  TW: {
    TPE: [
      { street1: 'No. 45, Section 5, Xinyi Rd', street2: '6F-2', city: 'Taipei City', state: 'Taipei City', stateCode: 'TPE', stateZh: '台北市', postalCode: '110', phone: '02-5555-0148' },
      { street1: 'No. 120, Section 4, Zhongxiao E Rd', street2: '8F-1', city: 'Taipei City', state: 'Taipei City', stateCode: 'TPE', stateZh: '台北市', postalCode: '106', phone: '02-5555-0176' },
    ],
    NTPC: [
      { street1: 'No. 28, Xianmin Blvd, Banqiao Dist', street2: '5F-3', city: 'New Taipei City', state: 'New Taipei City', stateCode: 'NTPC', stateZh: '新北市', postalCode: '220', phone: '02-5555-0193' },
    ],
    TXG: [
      { street1: 'No. 301, Section 3, Taiwan Blvd', street2: '4F-1', city: 'Taichung City', state: 'Taichung City', stateCode: 'TXG', stateZh: '台中市', postalCode: '407', phone: '04-5555-0152' },
    ],
  },
  GB: {
    LDN: [
      { street1: '221B Baker Street', street2: 'Flat 304', city: 'London', state: 'Greater London', stateCode: 'LDN', stateZh: '伦敦', postalCode: 'NW1 6XE', phone: '020-7946-0142' },
      { street1: '30 St Mary Axe', street2: 'Suite 410', city: 'London', state: 'Greater London', stateCode: 'LDN', stateZh: '伦敦', postalCode: 'EC3A 8EP', phone: '020-7946-0185' },
    ],
    MAN: [
      { street1: '55 King Street', street2: 'Apt 208', city: 'Manchester', state: 'Greater Manchester', stateCode: 'MAN', stateZh: '曼彻斯特', postalCode: 'M2 4LQ', phone: '0161-496-0163' },
    ],
  },
  CA: {
    AB: [
      { street1: '225 6 Ave SW', street2: 'Suite 510', city: 'Calgary', state: 'Alberta', stateCode: 'AB', stateZh: '艾伯塔省', postalCode: 'T2P 1N2', phone: '403-555-0148' },
      { street1: '10180 101 St NW', street2: 'Apt 404', city: 'Edmonton', state: 'Alberta', stateCode: 'AB', stateZh: '艾伯塔省', postalCode: 'T5J 3S4', phone: '780-555-0174' },
    ],
    ON: [
      { street1: '181 Bay Street', street2: 'Unit 902', city: 'Toronto', state: 'Ontario', stateCode: 'ON', stateZh: '安大略省', postalCode: 'M5J 2T3', phone: '416-555-0162' },
    ],
    BC: [
      { street1: '1055 W Georgia St', street2: 'Apt 708', city: 'Vancouver', state: 'British Columbia', stateCode: 'BC', stateZh: '不列颠哥伦比亚省', postalCode: 'V6E 3P3', phone: '604-555-0195' },
    ],
  },
  AU: {
    NSW: [
      { street1: '200 George Street', street2: 'Unit 504', city: 'Sydney', state: 'New South Wales', stateCode: 'NSW', stateZh: '新南威尔士州', postalCode: '2000', phone: '02-5550-0148' },
    ],
    VIC: [
      { street1: '360 Collins Street', street2: 'Apt 312', city: 'Melbourne', state: 'Victoria', stateCode: 'VIC', stateZh: '维多利亚州', postalCode: '3000', phone: '03-5550-0172' },
    ],
  },
  DE: {
    BE: [
      { street1: 'Friedrichstrasse 112', street2: 'Whg 402', city: 'Berlin', state: 'Berlin', stateCode: 'BE', stateZh: '柏林', postalCode: '10117', phone: '030-5557-0142' },
    ],
    BY: [
      { street1: 'Maximilianstrasse 28', street2: 'Apt 305', city: 'Munich', state: 'Bavaria', stateCode: 'BY', stateZh: '巴伐利亚州', postalCode: '80539', phone: '089-5557-0186' },
    ],
  },
  KR: {
    SEOUL: [
      { street1: '152 Teheran-ro, Gangnam-gu', street2: '#604', city: 'Seoul', state: 'Seoul', stateCode: 'SEOUL', stateZh: '首尔特别市', postalCode: '06236', phone: '02-555-0148' },
    ],
    GG: [
      { street1: '235 Pangyoyeok-ro, Bundang-gu', street2: '#408', city: 'Seongnam-si', state: 'Gyeonggi-do', stateCode: 'GG', stateZh: '京畿道', postalCode: '13494', phone: '031-555-0173' },
    ],
  },
};

function pickRandom(list, rng = Math.random) {
  return list[Math.floor(rng() * list.length)];
}

/**
 * 为指定国家与子地区生成一条完整、格式合规的地址
 * 对 CUSTOM 自定义地区也提供干净的可编辑模板。
 */
export function generateAddress(countryCode = 'US', subRegionCode = null, rng = Math.random) {
  const fullName = `${pickRandom(FIRST_NAMES_EN, rng)} ${pickRandom(LAST_NAMES_EN, rng)}`;

  if (countryCode === 'CUSTOM' || !ADDRESS_POOL[countryCode]) {
    return {
      countryCode,
      subRegionCode: subRegionCode || '',
      fullName,
      street1: '100 Main Street',
      street2: `Suite ${Math.floor(100 + rng() * 800)}`,
      city: subRegionCode || 'Central City',
      state: subRegionCode || '',
      stateCode: subRegionCode || '',
      stateZh: subRegionCode || '',
      postalCode: '10001',
      phone: '',
      formatted: `100 Main Street, ${subRegionCode || 'Central City'} 10001`,
    };
  }

  const countryPool = ADDRESS_POOL[countryCode];
  const subKeys = Object.keys(countryPool);
  const chosenSubKey = (subRegionCode && countryPool[subRegionCode]) ? subRegionCode : subKeys[0];
  const base = pickRandom(countryPool[chosenSubKey], rng);

  const unitSuffix = Math.floor(100 + rng() * 800);
  const street2 = base.street2.replace(/\d+/, String(unitSuffix));

  return {
    countryCode,
    subRegionCode: chosenSubKey,
    fullName,
    street1: base.street1,
    street2,
    city: base.city,
    state: base.state,
    stateCode: base.stateCode,
    stateZh: base.stateZh || base.state,
    postalCode: base.postalCode,
    phone: base.phone,
    formatted: `${base.street1}, ${street2}, ${base.city}, ${base.stateCode} ${base.postalCode}`,
  };
}

export function listAvailableSubRegions(countryCode = 'US') {
  return Object.keys(ADDRESS_POOL[countryCode] || {});
}
