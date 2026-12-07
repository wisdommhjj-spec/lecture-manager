// 데모 데이터가 샘플 서류 이미지를 canvas로 그리므로, 테스트(node)에서는 아무것도 그리지 않는 가짜 canvas를 쓴다.
const ctx = new Proxy({}, { get: () => () => ({ width: 0 }), set: () => true });
(globalThis as unknown as { document: unknown }).document = {
  createElement: () => ({ getContext: () => ctx, toDataURL: () => "data:image/png;base64,", width: 0, height: 0 }),
};
