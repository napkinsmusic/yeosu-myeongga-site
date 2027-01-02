/*
 * 상품 상세 정보가 확정되기 전 사용하는 카탈로그 초안입니다.
 * 가격, 이미지, 용량, 재고가 입력되기 전에는 상세 페이지와 주문으로 연결하지 않습니다.
 */
(function initializeProductData(global) {
  const categories = [
    { id: 'jang', name: '게장·장', displayOrder: 1 },
    { id: 'kimchi', name: '김치', displayOrder: 2 },
    { id: 'fish', name: '생선', displayOrder: 3 },
    { id: 'side-dish', name: '젓갈·반찬', displayOrder: 4 },
    { id: 'gift-set', name: '선물세트', displayOrder: 5 },
  ];

  const productGroups = [
    {
      category: 'kimchi',
      names: ['돌산 갓김치', '파김치', '알타리김치', '고들빼기'],
    },
    {
      category: 'jang',
      names: [
        '꽃게 간장게장',
        '돌게 간장게장',
        '새우대하장',
        '전복 장조림',
        '전복대하장',
      ],
    },
    {
      category: 'fish',
      names: ['고등어', '갈치', '스팀으로 찐 민어', '굴비', '스팀으로 찐 보리굴비', '조기'],
    },
    {
      category: 'side-dish',
      names: [
        '갈치속젓',
        '고추장 굴비',
        '백명란',
        '백명란 + 고추장굴비',
        '멸치소(지리)',
        '멸치중(고주바)',
        '멸치 세트',
      ],
    },
    {
      category: 'gift-set',
      names: [
        '보리굴비 + 갓김치',
        '민어 + 보리굴비 + 갓김치',
        '락앤락 전복 장조림 세트',
        '기타 복합 구성 상품',
      ],
    },
  ];

  const ids = [
    ['dolsan-gat-kimchi', 'green-onion-kimchi', 'altari-kimchi', 'gat-godeulppaegi'],
    [
      'blue-crab-soy-gejang',
      'stone-crab-soy-gejang',
      'prawn-jang',
      'abalone-jangjorim',
      'abalone-prawn-jang',
    ],
    ['mackerel', 'hairtail', 'croaker', 'gulbi', 'steamed-barley-gulbi', 'tilefish'],
    [
      'hairtail-jeotgal',
      'gochujang-gulbi',
      'pollack-roe',
      'pollack-roe-gulbi-jangajji',
      'anchovy-small-jiri',
      'anchovy-medium-gojuba',
      'anchovy-set',
    ],
    [
      'barley-gulbi-gat-kimchi',
      'croaker-barley-gulbi-gat-kimchi',
      'locknlock-abalone-jangjorim-set',
      'mixed-gift-set',
    ],
  ];

  const featuredProductOrder = new Map([
    ['blue-crab-soy-gejang', 1],
    ['dolsan-gat-kimchi', 2],
    ['croaker-soup', 3],
    ['steamed-barley-gulbi', 4],
  ]);

  const productDisplayOrder = new Map([
    'blue-crab-soy-gejang',
    'dolsan-gat-kimchi',
    'croaker-soup',
    'steamed-barley-gulbi',
    'prawn-jang',
    'abalone-jangjorim',
    'gochujang-gulbi',
    'pollack-roe',
    'hairtail',
    'gulbi',
    'mackerel',
    'tilefish',
    'croaker',
    'hairtail-jeotgal',
    // 700원 결제 테스트 상품. 없애려면 이 항목과 아래 payment-test-700 상품을 지우면 됩니다.
    'payment-test-700',
  ].map((id, index) => [id, index]));

  const hiddenProductIds = new Set([
    'abalone-prawn-jang',
    'pollack-roe-gulbi-jangajji',
    'anchovy-set',
    // 돌게 간장게장. 다시 노출하려면 이 항목을 지우면 됩니다.
    'stone-crab-soy-gejang',
    // 고들빼기. 다시 노출하려면 이 항목을 지우면 됩니다.
    'gat-godeulppaegi',
    // 파김치. 다시 노출하려면 이 항목을 지우면 됩니다.
    'green-onion-kimchi',
    // 알타리김치. 다시 노출하려면 이 항목을 지우면 됩니다.
    'altari-kimchi',
    // 멸치소(지리). 다시 노출하려면 이 항목을 지우면 됩니다.
    'anchovy-small-jiri',
    // 멸치중(고주바). 다시 노출하려면 이 항목을 지우면 됩니다.
    'anchovy-medium-gojuba',
    // 굴비. 다시 노출하려면 이 항목을 지우면 됩니다.
    'gulbi',
    // 갈치속젓. 다시 노출하려면 이 항목을 지우면 됩니다.
    'hairtail-jeotgal',
  ]);
  const hiddenCategoryIds = new Set(['gift-set']);

  function assetUrl(path) {
    const root = window.YEOSU_ASSET_ROOT || './';
    return path.startsWith('./') ? root + path.slice(2) : path;
  }

  window.YEOSU_ASSET_URL = assetUrl;

  function namedProductImage(name) {
    return assetUrl(`./assets/images/products/${name}.webp`);
  }

  function namedProductVideo(name) {
    return assetUrl(`./assets/video/products/${name}.mp4`);
  }

  function namedSetMenuImage(fileName) {
    return assetUrl(`./assets/set_menu_image/${fileName}`);
  }

  let productNumber = 0;
  const products = productGroups.flatMap((group, groupIndex) =>
    group.names.map((name, displayOrder) => {
      productNumber += 1;
      const id = ids[groupIndex][displayOrder];
      const image = namedProductImage(name);
      return {
        id,
        productCode: `YM-D${String(productNumber).padStart(3, '0')}`,
        name,
        category: group.category,
        price: null,
        originalPrice: null,
        salePrice: null,
        description: '',
        shortDescription: '',
        images: [],
        thumbnail: image,
        video: namedProductVideo(name),
        stock: null,
        isSoldOut: false,
        isFeatured: featuredProductOrder.has(id),
        featuredOrder: featuredProductOrder.get(id) ?? null,
        shippingFee: null,
        origin: '',
        manufacturer: '(주)전남산업콘텐츠연구원',
        storageMethod: '',
        displayOrder: displayOrder + 1,
        isVisible: !hiddenProductIds.has(id) && !hiddenCategoryIds.has(group.category),
        isDeleted: false,
        isDraft: true,
      };
    }),
  );

  products.push({
    id: 'croaker-soup',
    productCode: `YM-D${String(productNumber + 1).padStart(3, '0')}`,
    name: '민어곰탕',
    category: 'featured-only',
    price: null,
    originalPrice: null,
    salePrice: null,
    description: '',
    shortDescription: '',
    images: [],
    thumbnail: namedProductImage('민어곰탕'),
    video: namedProductVideo('민어곰탕'),
    stock: null,
    isSoldOut: false,
    isFeatured: true,
    featuredOrder: featuredProductOrder.get('croaker-soup'),
    shippingFee: null,
    origin: '',
    manufacturer: '(주)전남산업콘텐츠연구원',
    storageMethod: '',
    displayOrder: 1,
    isVisible: true,
    isDeleted: false,
    isDraft: true,
  });

  // 700원 결제 테스트 상품. 목록 맨 아래에 두고, 테스트가 끝나면 이 상품을 지우면 됩니다.
  products.push({
    id: 'payment-test-700',
    productCode: 'YM-TEST-700',
    name: '700원 테스트 상품',
    category: 'side-dish',
    price: 700,
    originalPrice: 700,
    salePrice: null,
    description: '결제 테스트용 상품입니다.',
    shortDescription: '결제 테스트용 상품입니다.',
    images: [],
    thumbnail: '',
    video: '',
    stock: null,
    isSoldOut: false,
    isFeatured: false,
    featuredOrder: null,
    shippingFee: null,
    origin: '',
    manufacturer: '(주)전남산업콘텐츠연구원',
    storageMethod: '',
    displayOrder: 99,
    isVisible: true,
    isDeleted: false,
    isDraft: false,
  });

  products.push({
    id: 'seollal-hyodo-hansang',
    productCode: 'YM-SET-SEOLLAL',
    name: '설날 효도 한상 세트',
    category: 'gift-set',
    price: 162000,
    originalPrice: 172000,
    salePrice: 162000,
    description: '꽃게 간장게장 2.5kg, 새우장 500g (약 9마리), 조기 3미, 돌산 갓김치 1kg, 고추장굴비 1개 (100g), 백명란 1개 (200g)',
    shortDescription: '꽃게 간장게장 2.5kg, 새우장 500g (약 9마리), 조기 3미, 돌산 갓김치 1kg, 고추장굴비 1개 (100g), 백명란 1개 (200g)',
    setLead: '총 6종',
    setItems: [
      { name: '꽃게 간장게장', spec: '2.5kg', image: '꽃게 간장게장.webp', productId: 'blue-crab-soy-gejang' },
      { name: '새우장', spec: '500g (약 9마리)', image: '새우장 9마리.jpg', productId: 'prawn-jang' },
      { name: '조기', spec: '3미', image: '조기 3미.jpg', productId: 'tilefish' },
      { name: '돌산 갓김치', spec: '1kg', image: '돌산 갓김치.webp', productId: 'dolsan-gat-kimchi' },
      { name: '고추장굴비', spec: '1개 (100g)', image: '고추장 굴비.webp', productId: 'gochujang-gulbi' },
      { name: '백명란', spec: '1개 (200g)', image: '백명란.webp', productId: 'pollack-roe' },
    ],
    images: [namedSetMenuImage('효도 세트.png')],
    media: [namedSetMenuImage('효도 세트.png')],
    thumbnail: namedProductImage('꽃게 간장게장'),
    video: '',
    stock: null,
    isSoldOut: false,
    isFeatured: false,
    featuredOrder: null,
    shippingFee: null,
    origin: '',
    manufacturer: '(주)전남산업콘텐츠연구원',
    storageMethod: '',
    displayOrder: 100,
    isVisible: true,
    isDeleted: false,
    isDraft: false,
  });

  products.push({
    id: 'seollal-bapduduk-4',
    productCode: 'YM-SET-SEOLLAL-B',
    name: '설날 밥도둑 4종 세트',
    category: 'gift-set',
    price: 127000,
    originalPrice: 137000,
    salePrice: 127000,
    description: '꽃게 간장게장 2.5kg, 조기 3미, 고추장굴비 1개 (100g), 돌산 갓김치 1kg',
    shortDescription: '꽃게 간장게장 2.5kg, 조기 3미, 고추장굴비 1개 (100g), 돌산 갓김치 1kg',
    setLead: '총 4종',
    setItems: [
      { name: '꽃게 간장게장', spec: '2.5kg', image: '꽃게 간장게장.webp', productId: 'blue-crab-soy-gejang' },
      { name: '조기', spec: '3미', image: '조기 3미.jpg', productId: 'tilefish' },
      { name: '고추장굴비', spec: '1개 (100g)', image: '고추장 굴비.webp', productId: 'gochujang-gulbi' },
      { name: '돌산 갓김치', spec: '1kg', image: '돌산 갓김치.webp', productId: 'dolsan-gat-kimchi' },
    ],
    images: [namedSetMenuImage('밥도둑 세트.png')],
    media: [namedSetMenuImage('밥도둑 세트.png')],
    thumbnail: namedProductImage('꽃게 간장게장'),
    video: '',
    stock: null,
    isSoldOut: false,
    isFeatured: false,
    featuredOrder: null,
    shippingFee: null,
    origin: '',
    manufacturer: '(주)전남산업콘텐츠연구원',
    storageMethod: '',
    displayOrder: 101,
    isVisible: true,
    isDeleted: false,
    isDraft: false,
  });

  products.push({
    id: 'seollal-gamsa-silsok',
    productCode: 'YM-SET-SEOLLAL-C',
    name: '설날 감사 실속 세트',
    category: 'gift-set',
    price: 86000,
    originalPrice: 96000,
    salePrice: 86000,
    description: '새우장 1kg (17마리 이상), 조기 3미, 돌산 갓김치 1kg',
    shortDescription: '새우장 1kg (17마리 이상), 조기 3미, 돌산 갓김치 1kg',
    setLead: '총 3종',
    setItems: [
      { name: '새우장', spec: '1kg (17마리 이상)', image: '새우대하장.webp', productId: 'prawn-jang' },
      { name: '조기', spec: '3미', image: '조기 3미.jpg', productId: 'tilefish' },
      { name: '돌산 갓김치', spec: '1kg', image: '돌산 갓김치.webp', productId: 'dolsan-gat-kimchi' },
    ],
    images: [namedSetMenuImage('실속세트.png')],
    media: [namedSetMenuImage('실속세트.png')],
    thumbnail: namedProductImage('새우대하장'),
    video: '',
    stock: null,
    isSoldOut: false,
    isFeatured: false,
    featuredOrder: null,
    shippingFee: null,
    origin: '',
    manufacturer: '(주)전남산업콘텐츠연구원',
    storageMethod: '',
    displayOrder: 102,
    isVisible: true,
    isDeleted: false,
    isDraft: false,
    options: [
      { id: 'base', label: '기본 구성', price: 86000 },
      { id: 'abalone', label: '전복 500g 추가', price: 116000, item: { name: '전복', spec: '500g' } },
    ],
  });

  const productDraftExtras = {
    'steamed-barley-gulbi': {
      name: '보리굴비',
      nameNote: '(스팀으로 찐)',
      images: [
        assetUrl('./assets/images/products/스팀으로 찐 보리굴비 2.jpg'),
        assetUrl('./assets/images/products/스팀으로 찐 보리굴비 3.jpg'),
        assetUrl('./assets/images/products/스팀으로 찐 보리굴비 4.jpg'),
      ],
      options: [
        { id: '1pc', label: '1마리', price: 15000 },
        { id: '5pc-kimchi', label: '5마리 + 갓김치 1Kg', price: 75000 },
        { id: '10pc-kimchi', label: '10마리 + 갓김치 1Kg', price: 150000 },
      ],
      productInfoSheet: {
        rows: [
          ['제품명', '보리굴비 (스팀으로 찐)'],
          ['판매가격·내용량', '1마리 15,000원'],
          ['식품의 유형', '기타 수산물가공품 (비살균)'],
          ['원재료명', '굴비 100%'],
          ['원산지', '수입산 (제조: 한국 영광)'],
          ['제조사 정보', '(주)여수명가 / 전라남도 여수시 돌산읍 신추길 6 (품목제조보고번호: 2006050649761)'],
          ['소비기한', '제조일로부터 2년 (제품 별도 표기일까지)'],
          ['포장재질', 'PE/PPT 포장 (냉동 보관)'],
          ['영양정보', '1팩(1회 제공량)당 아래 표 참조'],
          ['유전자변형식품 여부', '해당 없음'],
          ['수입신고 여부', '수입산 원재료 사용 (수입신고 확인 필요)'],
          [
            '소비자 안전 주의사항',
            '알레르기 유발물질: 조기(굴비) 함유 / 냉동(-18℃ 이하) 보관 및 섭취 시 잔가시 주의',
          ],
        ],
        nutrition: {
          title: '영양정보 (1팩 / 1회 제공량당)',
          columns: ['영양성분', '함량'],
          items: [
            ['열량', '138kcal (지방으로부터 열량 31kcal)'],
            ['나트륨', '78mg (3%)'],
            ['총탄수화물', '1.06g (0%)'],
            ['당분', '0g'],
            ['식이섬유', '0g (0%)'],
            ['총지방', '3.47g (5%)'],
            ['포화지방', '1.119g (6%)'],
            ['다포화지방', '0.617g'],
            ['불포화지방', '1.161g'],
            ['콜레스테롤', '72mg (24%)'],
            ['단백질', '24.84g'],
            ['칼륨', '490mg'],
            ['비타민 A', '2%'],
            ['칼슘', '3%'],
            ['비타민 C', '1%'],
            ['철분', '2%'],
          ],
        },
      },
    },
    croaker: {
      name: '민어',
      nameNote: '(스팀으로 찐)',
      options: [
        { id: '1pc', label: '1마리', price: 13000 },
        { id: '5pc-kimchi', label: '5마리 + 갓김치 1Kg', price: 70000 },
        { id: '10pc-kimchi', label: '10마리 + 갓김치 1Kg', price: 130000 },
      ],
      productInfoSheet: {
        rows: [
          ['제품명', '민어 (스팀으로 찐)'],
          ['판매가격·내용량', '1마리 13,000원 / 5마리 + 갓김치 1Kg 70,000원 / 10마리 + 갓김치 1Kg 130,000원'],
          ['식품의 유형', '기타 수산물가공품 (비살균)'],
          ['원재료명', '민어 100%'],
          ['원산지', '국내산(자연산)'],
          ['제조사 정보', '(주)여수명가 / 전라남도 여수시 돌산읍 신추길 6 (품목보고번호: 2006050649757)'],
          ['소비기한', '제조일로부터 2년'],
          ['포장재질', '비닐 압축 포장(PE/PET)'],
          ['영양정보', '100g당 아래 표 참조'],
          ['유전자변형식품 여부', '해당 없음'],
          ['수입신고 여부', '해당 없음'],
          ['소비자 안전 주의사항', '알레르기 유발물질: 민어 함유 / 냉동(-18℃ 이하) 보관 및 섭취 시 잔가시 주의'],
        ],
        nutrition: {
          title: '영양정보 (100g당)',
          columns: ['영양성분', '함량'],
          items: [
            ['열량', '122.1kcal'],
            ['나트륨', '339.3mg (17%)'],
            ['탄수화물', '1.5g (0%)'],
            ['당류', '불검출 (0%)'],
            ['지방', '2.5g (5%)'],
            ['포화지방', '2.3g (15%)'],
            ['트랜스지방', '불검출'],
            ['콜레스테롤', '123.3mg (41%)'],
            ['단백질', '23.4g (43%)'],
            ['식이섬유', '불검출 (0%)'],
            ['칼슘', '30.5mg (4%)'],
            ['철', '2.9mg (24%)'],
            ['칼륨', '277.9mg (8%)'],
            ['비타민 D', '불검출 (0%)'],
          ],
        },
      },
    },
    'croaker-soup': {
      options: [
        { id: '1pack', label: '1kg (1팩)', price: 16000 },
      ],
      productInfoSheet: {
        rows: [
          ['제품명', '민어곰탕'],
          ['판매가격·내용량', '1kg (1팩) 16,000원'],
          ['식품의 유형', '즉석조리식품'],
          [
            '원재료명',
            '민어, 정제수, 전복, 표고버섯, 계란, 대파, 고추, 마늘, 생강, 소금, 조미육수 등 (실제 라벨 배합비로 교체 필요)',
          ],
          ['원산지', '국내산(자연산)'],
          ['제조사 정보', '(주)여수명가 / 전라남도 여수시 돌산읍 신추길 6'],
          ['소비기한', '제품 별도 표기일까지(냉동 -18℃ 이하 또는 냉장 0~10℃ 보관)'],
          ['포장재질', '플라스틱 용기(폴리프로필렌/PP) 또는 파우치'],
          ['영양정보', '100g당 아래 표 참조(임시 추정치)'],
          ['유전자변형식품 여부', '해당 없음'],
          ['수입신고 여부', '해당 없음'],
          [
            '소비자 안전 주의사항',
            '알레르기 유발물질: 전복, 계란 함유 / 조리·섭취 시 뜨거운 국물 및 잔가시 주의',
          ],
        ],
        nutrition: {
          title: '영양정보 (100g당 · 임시 추정치)',
          columns: ['영양성분', '함량'],
          items: [
            ['열량', '약 65kcal'],
            ['나트륨', '약 320mg'],
            ['탄수화물', '약 1.5g'],
            ['당류', '약 0.5g'],
            ['지방', '약 2.0g'],
            ['포화지방', '약 0.5g'],
            ['트랜스지방', '0g'],
            ['콜레스테롤', '약 35mg'],
            ['단백질', '약 10.0g'],
            ['식이섬유', '약 0.2g'],
          ],
        },
      },
    },
    'prawn-jang': {
      images: [
        assetUrl('./assets/images/products/새우대하장 2.jpg'),
        assetUrl('./assets/images/products/새우대하장 3.jpg'),
        assetUrl('./assets/images/products/새우대하장 4.jpg'),
      ],
      options: [
        { id: '200g', label: '200g (5마리)', price: 10000 },
        { id: '500g', label: '500g (9마리)', price: 25000 },
        { id: '1kg', label: '1kg (17마리 이상)', price: 40000 },
        { id: '2kg', label: '2kg (35마리 이상)', price: 70000 },
      ],
      productInfoSheet: {
        rows: [
          ['제품명', '새우대하장 (새우간장)'],
          ['판매가격·내용량', '200g (5마리) 10,000원 / 500g (9마리) 25,000원 / 1kg (17마리 이상) 40,000원 / 2kg (35마리 이상) 70,000원'],
          ['식품의 유형', '절임식품'],
          [
            '원재료명',
            '육수 68%(정제수 73%, 멸치 15%, 다시마 10%, 양파 0.5%, 매실 0.5%, 생강 0.5%, 사과 0.5%), 새우 25%, 혼합간장 6%, 미림 0.5%, 마늘 0.3%, 표고버섯 0.2%',
          ],
          ['원산지', '국내산(자연산)'],
          [
            '제조사 정보',
            '(주)여수명가 / 전남광주통합특별시 여수시 돌산읍 신추길 6 (품목제조보고번호: 2006050649716)',
          ],
          ['소비기한', '제조일로부터 6개월 (제품 별도 표기일까지)'],
          ['포장재질', '합성수지(PP/PET)'],
          ['영양정보', '100g당 아래 표 참조 (임시 추정치)'],
          ['유전자변형식품 여부', '해당 없음'],
          ['수입신고 여부', '해당 없음'],
          [
            '소비자 안전 주의사항',
            '알레르기 유발물질: 새우, 대두, 밀 함유 / -18℃ 이하 냉동 보관 및 해동 후 빠른 섭취',
          ],
        ],
        nutrition: {
          title: '영양정보 (100g당 · 임시 추정치)',
          columns: ['영양성분', '함량'],
          items: [
            ['열량', '약 95kcal'],
            ['나트륨', '약 1,180mg'],
            ['탄수화물', '약 8.5g'],
            ['당류', '약 6.0g'],
            ['지방', '약 1.2g'],
            ['포화지방', '약 0.3g'],
            ['트랜스지방', '0g'],
            ['콜레스테롤', '약 85mg'],
            ['단백질', '약 12.5g'],
            ['식이섬유', '약 0.4g'],
          ],
        },
      },
    },
    'abalone-jangjorim': {
      images: [
        assetUrl('./assets/images/products/전복 장조림 2.jpg'),
        assetUrl('./assets/images/products/전복 장조림 3.jpg'),
        assetUrl('./assets/images/products/전복 장조림 4.jpg'),
      ],
      options: [
        { id: '200g', label: '200g (4마리, 간장 포함)', price: 10000 },
        { id: '500g', label: '500g (10마리, 간장 포함)', price: 30000 },
        { id: '1kg', label: '1kg (25마리 이상, 간장 포함)', price: 60000 },
        { id: '2kg', label: '2kg (30마리 이상, 간장 포함)', price: 85000 },
      ],
      productInfoSheet: {
        rows: [
          ['제품명', '전복 장조림'],
          ['판매가격·내용량', '200g (4마리, 간장 포함) 10,000원 / 500g (10마리, 간장 포함) 30,000원 / 1kg (25마리 이상, 간장 포함) 60,000원 / 2kg (30마리 이상, 간장 포함) 85,000원'],
          ['식품의 유형', '절임식품'],
          [
            '원재료명',
            '활전복 55%, 육수 38%(다시멸치 25%, 다시마 15%, 양파즙 15%, 생강 15%, 매실 15%, 사과 15%), 간장 6.5%, 마늘 0.3%, 표고버섯 0.2%',
          ],
          ['원산지', '국내산(자연산)'],
          ['제조사 정보', '(주)여수명가 / 전라남도 여수시 돌산읍 신추길 6 (품목보고번호: 20060506497-4)'],
          ['소비기한', '제품 별도 표기일까지'],
          ['포장재질', '플라스틱 용기(폴리프로필렌/PP)'],
          ['영양정보', '100g당 아래 표 참조'],
          ['유전자변형식품 여부', '해당 없음'],
          ['수입신고 여부', '해당 없음'],
          ['소비자 안전 주의사항', '알레르기 유발물질: 전복, 대두, 밀 함유 / 수령 후 냉장(0~10℃) 보관'],
        ],
        nutrition: {
          title: '영양정보 (100g당)',
          columns: ['영양성분', '함량'],
          items: [
            ['열량', '90.8kcal'],
            ['나트륨', '1,306.8mg (65%)'],
            ['탄수화물', '12.7g (4%)'],
            ['당류', '7.9g (8%)'],
            ['지방', '1.2g (2%)'],
            ['포화지방', '0.0g (0%)'],
            ['트랜스지방', '불검출'],
            ['콜레스테롤', '63.6mg (21%)'],
            ['단백질', '7.3g (13%)'],
            ['식이섬유', '불검출 (0%)'],
            ['칼슘', '40.8mg (6%)'],
            ['철', '2.0mg (17%)'],
            ['칼륨', '107.3mg (3%)'],
            ['비타민 D', '불검출 (0%)'],
          ],
        },
      },
    },
    'gochujang-gulbi': {
      options: [
        { id: '100g', label: '100g', price: 6000 },
      ],
      productInfoSheet: {
        rows: [
          ['제품명', '고추장 굴비'],
          ['판매가격·내용량', '100g 6,000원'],
          ['식품의 유형', '절임식품 (비살균)'],
          [
            '원재료명',
            '굴비채(국산) 65%, 고추장 22%, 물엿 4%, 고춧가루(국내산) 3%, 매실엑기스 2%, 홍게맛간장소스 1%, 간마늘 1%, 액젓 1%, 후추가루 0.5%, 생강가루 0.5%',
          ],
          ['원산지', '국내산(자연산)'],
          ['제조사 정보', '(주)여수명가 / 전라남도 여수시 돌산읍 신추길 6 (품목제조보고번호: 2006050649759)'],
          ['소비기한', '제조일로부터 2년 (제품 별도 표기일까지)'],
          ['포장재질', '플라스틱 용기(폴리프로필렌/PP)'],
          ['영양정보', '100g당 아래 표 참조'],
          ['유전자변형식품 여부', '해당 없음'],
          ['수입신고 여부', '해당 없음'],
          [
            '소비자 안전 주의사항',
            '알레르기 유발물질: 게, 대두, 밀 함유 / 냉동(-18℃ 이하) 보관 및 섭취 시 잔가시 주의',
          ],
        ],
        nutrition: {
          title: '영양정보 (100g당)',
          columns: ['영양성분', '함량'],
          items: [
            ['열량', '274kcal'],
            ['나트륨', '1,111mg'],
            ['탄수화물', '47.8g'],
            ['당류', '17g'],
            ['지방', '3.2g'],
            ['포화지방', '2.2g'],
            ['트랜스지방', '0g'],
            ['콜레스테롤', '128.6mg'],
            ['단백질', '13.6g'],
          ],
        },
      },
    },
    'pollack-roe': {
      options: [
        { id: '200g', label: '200g', price: 10000 },
      ],
      productInfoSheet: {
        rows: [
          ['제품명', '백명란'],
          ['판매가격·내용량', '200g 10,000원'],
          ['식품의 유형', '절임식품(또는 수산물가공품)'],
          ['원재료명', '명란, 정제수, 천일염, 청주/주정, 조미액 등 (실제 라벨 배합비로 교체 필요)'],
          ['원산지', '국내산(자연산)'],
          ['제조사 정보', '(주)여수명가 / 전라남도 여수시 돌산읍 신추길 6'],
          ['소비기한', '제품 별도 표기일까지(냉동 -18℃ 이하 또는 냉장 0~10℃ 보관)'],
          ['포장재질', '플라스틱 용기(폴리프로필렌/PP)'],
          ['영양정보', '100g당 아래 표 참조(임시 추정치)'],
          ['유전자변형식품 여부', '해당 없음'],
          ['수입신고 여부', '해당 없음'],
          [
            '소비자 안전 주의사항',
            '알레르기 유발물질: 대구/명태류 함유 / 냉동(-18℃ 이하) 보관 및 해동 후 빠른 섭취',
          ],
        ],
        nutrition: {
          title: '영양정보 (100g당 · 임시 추정치)',
          columns: ['영양성분', '함량'],
          items: [
            ['열량', '약 120kcal'],
            ['나트륨', '약 1,650mg'],
            ['탄수화물', '약 1.5g'],
            ['당류', '약 0.5g'],
            ['지방', '약 2.5g'],
            ['포화지방', '약 0.5g'],
            ['트랜스지방', '0g'],
            ['콜레스테롤', '약 280mg'],
            ['단백질', '약 22.0g'],
            ['식이섬유', '0g'],
          ],
        },
      },
    },
    hairtail: {
      options: [
        { id: '1pc', label: '1개', price: 12000 },
        { id: '3pc', label: '3개', price: 33000 },
        { id: '5pc', label: '5개', price: 50000 },
      ],
      productInfoSheet: {
        rows: [
          ['제품명', '갈치'],
          ['판매가격·내용량', '1개 12,000원'],
          ['식품의 유형', '기타 수산물가공품 (비살균)'],
          ['원재료명', '갈치 99.6%, 천일염 0.4%'],
          ['원산지', '국내산(자연산)'],
          ['제조사 정보', '(주)여수명가 / 전라남도 여수시 돌산읍 신추길 6 (품목보고번호: 2006050649754)'],
          ['소비기한', '제조일로부터 2년'],
          ['포장재질', '비닐 압축 포장(PE/PPT)'],
          ['영양정보', '100g당 아래 표 참조'],
          ['유전자변형식품 여부', '해당 없음'],
          ['수입신고 여부', '해당 없음'],
          ['소비자 안전 주의사항', '알레르기 유발물질: 갈치 함유 / 냉동(-18℃ 이하) 보관 및 잔가시 주의'],
        ],
        nutrition: {
          title: '영양정보 (100g당)',
          columns: ['영양성분', '함량'],
          items: [
            ['열량', '145.25kcal'],
            ['나트륨', '111.64mg'],
            ['탄수화물', '1.01g'],
            ['당류', '0.54g'],
            ['지방', '4.92g'],
            ['포화지방', '1.39g'],
            ['트랜스지방', '0.01g'],
            ['콜레스테롤', '47.80mg'],
            ['단백질', '15.83g'],
            ['수분 / 회분', '77.05g / 1.19g'],
          ],
        },
      },
    },
    mackerel: {
      options: [
        { id: '1pc', label: '1개', price: 4500 },
        { id: '3pc', label: '3개', price: 13000 },
        { id: '5pc', label: '5개', price: 20000 },
        { id: '7pc', label: '7개', price: 26000 },
      ],
      productInfoSheet: {
        rows: [
          ['제품명', '고등어'],
          ['판매가격·내용량', '1개 4,500원'],
          ['식품의 유형', '기타 수산물가공품 (비살균)'],
          ['원재료명', '고등어살 98.5%, 천일염 1.5%'],
          ['원산지', '국내산(자연산)'],
          ['제조사 정보', '(주)여수명가 / 전라남도 여수시 돌산읍 신추길 6 (품목제조보고번호: 2006050649760)'],
          ['소비기한', '제조일로부터 2년'],
          ['포장재질', '비닐 압축 포장(PE/PPT)'],
          ['영양정보', '100g당 아래 표 참조'],
          ['유전자변형식품 여부', '해당 없음'],
          ['수입신고 여부', '해당 없음'],
          ['소비자 안전 주의사항', '알레르기 유발물질: 고등어 함유 / 냉동(-18℃ 이하) 보관 및 잔가시 주의'],
        ],
        nutrition: {
          title: '영양정보 (100g당)',
          columns: ['영양성분', '함량'],
          items: [
            ['열량', '261.85kcal'],
            ['나트륨', '205mg'],
            ['탄수화물', '1.01g'],
            ['당류', '0.54g'],
            ['지방', '19.09g'],
            ['포화지방', '4.86g'],
            ['트랜스지방', '0.00g'],
            ['콜레스테롤', '43.83mg'],
            ['단백질', '20.80g'],
            ['수분 / 회분', '57.07g / 0.17g'],
          ],
        },
      },
    },
    tilefish: {
      name: '조기',
      options: [
        { id: '1pc', label: '1마리', price: 12000 },
      ],
      productInfoSheet: {
        rows: [
          ['제품명', '조기'],
          ['판매가격·내용량', '1마리 12,000원'],
          ['식품의 유형', '기타 수산물가공품 (또는 수산물)'],
          ['원재료명', '조기, 천일염 등 (실제 라벨 배합비로 교체 필요)'],
          ['원산지', '국내산(자연산)'],
          ['제조사 정보', '(주)여수명가 / 전라남도 여수시 돌산읍 신추길 6'],
          ['소비기한', '제품 별도 표기일까지(냉동 -18℃ 이하 보관)'],
          ['포장재질', '비닐 압축 포장(PE/PET)'],
          ['영양정보', '100g당 아래 표 참조(임시 추정치)'],
          ['유전자변형식품 여부', '해당 없음'],
          ['수입신고 여부', '해당 없음'],
          ['소비자 안전 주의사항', '알레르기 유발물질: 조기 함유 / 냉동(-18℃ 이하) 보관 및 섭취 시 잔가시 주의'],
        ],
        nutrition: {
          title: '영양정보 (100g당 · 임시 추정치)',
          columns: ['영양성분', '함량'],
          items: [
            ['열량', '약 110kcal'],
            ['나트륨', '약 180mg'],
            ['탄수화물', '약 0.5g'],
            ['당류', '약 0g'],
            ['지방', '약 2.5g'],
            ['포화지방', '약 0.7g'],
            ['트랜스지방', '0g'],
            ['콜레스테롤', '약 55mg'],
            ['단백질', '약 20.5g'],
            ['식이섬유', '0g'],
          ],
        },
      },
    },
    'dolsan-gat-kimchi': {
      images: [
        assetUrl('./assets/images/products/돌산 갓김치 2.jpg'),
        assetUrl('./assets/images/products/돌산 갓김치 3.jpg'),
        assetUrl('./assets/images/products/돌산 갓김치 4.jpg'),
      ],
      options: [
        { id: '1kg', label: '1Kg', price: 10000 },
      ],
      productInfoSheet: {
        rows: [
          ['제품명', '돌산 갓김치'],
          ['판매가격·내용량', '1kg 10,000원'],
          ['식품의 유형', '김치'],
          [
            '원재료명',
            '갓 74%, 밀가루풀 9.6%, 멸치젓 4.3%, 고춧가루 3.39%, 마늘 1.79%, 새우젓 1.4%, 소금 1%, 표고버섯 1%, 건고추 0.97%, 양파 0.88%, 대파 0.75%, 쪽파 0.6%, 생강 0.32%',
          ],
          ['원산지', '국내산(자연산)'],
          ['제조사 정보', '(주)여수명가 / 전라남도 여수시 돌산읍 신추길 6 (품목보고번호: 20060506497-7)'],
          ['소비기한', '제조일로부터 6개월 (제품 별도 표기일까지)'],
          ['포장재질', '플라스틱 용기(폴리프로필렌/PP)'],
          ['영양정보', '100g당 아래 표 참조'],
          ['유전자변형식품 여부', '해당 없음'],
          ['수입신고 여부', '해당 없음'],
          ['소비자 안전 주의사항', '알레르기 유발물질: 밀, 새우 함유 / 수령 후 냉장(0~10℃) 보관'],
        ],
        nutrition: {
          title: '영양정보 (100g당)',
          columns: ['영양성분', '함량'],
          items: [
            ['열량', '62.7kcal'],
            ['나트륨', '1,126.5mg (56%)'],
            ['탄수화물', '11.7g (4%)'],
            ['당류', '8.0g (8%)'],
            ['지방', '0.3g (1%)'],
            ['포화지방', '0.0g (0%)'],
            ['트랜스지방', '불검출'],
            ['콜레스테롤', '2.6mg (1%)'],
            ['단백질', '3.3g (6%)'],
          ],
        },
      },
    },
    'blue-crab-soy-gejang': {
      hideGalleryVideo: true,
      images: [
        `${assetUrl('./assets/images/products/꽃게 간장게장 2.jpg')}?v=20270103a`,
        `${assetUrl('./assets/images/products/꽃게 간장게장 3.jpg')}?v=20270103b`,
        `${assetUrl('./assets/images/products/꽃게 간장게장 4.jpg')}?v=20270103c`,
      ],
      storageMethod: '냉장보관',
      options: [
        { id: '1-3kg', label: '1.3Kg', price: 45000 },
        { id: '2-5kg', label: '2.5Kg', price: 85000 },
        { id: '3-5kg', label: '3.5Kg', price: 130000 },
      ],
      productInfoSheet: {
        rows: [
          ['제품명', '꽃게간장게장'],
          ['판매가격·내용량', '1.3kg 45,000원 / 2.5kg 85,000원 / 3.5kg 130,000원'],
          ['식품의 유형', '절임식품'],
          [
            '원재료명',
            '꽃게 55%, 육수 38%(다시멸치 25%, 다시마 15%, 양파즙 15%, 생강 15%, 매실 15%, 사과 15%), 간장 6.5%, 마늘 0.3%, 표고버섯 0.2%',
          ],
          ['원산지', '국내산(자연산)'],
          ['제조사 정보', '(주)여수명가 / 전라남도 여수시 돌산읍 신추길 6'],
          ['소비기한', '제품 별도 표기일까지'],
          ['포장재질', '플라스틱 용기(폴리프로필렌/PP)'],
          ['영양정보', '100g당 아래 표 참조'],
          ['유전자변형식품 여부', '해당 없음'],
          ['수입신고 여부', '해당 없음'],
          ['소비자 안전 주의사항', '알레르기 유발물질: 게, 대두, 밀 함유 / 수령 후 냉장(0~10℃) 보관'],
        ],
        nutrition: {
          title: '영양정보 (100g당)',
          columns: ['영양성분', '함량'],
          items: [
            ['열량', '107.3kcal'],
            ['나트륨', '1,232.7mg'],
            ['탄수화물', '12.9g'],
            ['당류', '7.8g'],
            ['지방', '1.3g'],
            ['포화지방', '0.4g'],
            ['트랜스지방', '불검출'],
            ['콜레스테롤', '91.2mg'],
            ['단백질', '11.5g'],
            ['식이섬유', '1.0g'],
            ['칼슘', '91.2mg'],
            ['철', '1.1mg'],
            ['칼륨', '111.0mg'],
            ['비타민 D', '불검출'],
          ],
        },
      },
    },
  };

  products.forEach((product) => {
    const extras = productDraftExtras[product.id];
    if (extras) Object.assign(product, extras);
  });

  products.sort(
    (a, b) =>
      (productDisplayOrder.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
      (productDisplayOrder.get(b.id) ?? Number.MAX_SAFE_INTEGER),
  );

  global.YEOSU_STORE = Object.freeze({
    catalogMode: 'draft',
    categories: Object.freeze(categories),
    products: Object.freeze(products),
  });
})(window);
