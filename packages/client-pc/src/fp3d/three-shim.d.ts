/** 373 — three는 3D 엔진(fp3dEngine.mjs · JS)에만 넘긴다. 게임 TS는 그 모양을 쓰지 않으므로 형만 비워 선언한다 */
declare module 'three' {
  const three: Record<string, unknown>;
  export = three;
}
