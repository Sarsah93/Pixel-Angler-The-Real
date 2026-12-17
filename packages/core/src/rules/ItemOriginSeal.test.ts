/**
 * @file ItemOriginSeal.test.ts
 * @description 403(2)차 — 산지 도장 칸(`<카탈로그 id>@<지역>`) 지킴 시험.
 *  도장을 떼는 길(itemBaseId · unsealItemId · parseProduceId · cropOfProduce)이 도장 없는 id와 같은 물건을 가리키는가.
 */
import { describe, it, expect } from 'vitest';
import { itemBaseId, unsealItemId, originSealOf, sealItemId, isInstanceId, makeInstanceId } from './ItemInstance.js';
import { parseProduceId, cropOfProduce, packOfLoose, cropStartOfItem } from '../db-schema/CropDatabase.js';
import { rawEatStatus } from '../db-schema/CropRawEatDatabase.js';
import { namulVariantOf } from '../db-schema/NamulDishes.js';

describe('산지 도장 id', () => {
  it('찍고 떼고 읽는다', () => {
    const id = sealItemId('crop_spinach', 'gyeongbuk_pohang');
    expect(id).toBe('crop_spinach@gyeongbuk_pohang');
    expect(unsealItemId(id)).toBe('crop_spinach');
    expect(itemBaseId(id)).toBe('crop_spinach');
    expect(originSealOf(id)).toBe('gyeongbuk_pohang');
    expect(originSealOf('crop_spinach')).toBeUndefined();
    expect(isInstanceId(id)).toBe(false);   // 도장 칸은 개체가 아니다(수량으로 쌓인다)
    // 다시 찍으면 도장을 바꾼다(겹쳐 붙지 않는다)
    expect(sealItemId(id, 'busan')).toBe('crop_spinach@busan');
  });

  it('개체 id는 그대로 다룬다', () => {
    const inst = makeInstanceId('shop_rod_float_53', 4);
    expect(itemBaseId(inst)).toBe('shop_rod_float_53');
    expect(unsealItemId(inst)).toBe(inst);
    expect(originSealOf(inst)).toBeUndefined();
  });

  it('수확물 조회는 도장을 뗀다(등급 꼬리도 그대로)', () => {
    expect(parseProduceId('crop_spinach_sp@gyeongbuk_pohang')).toEqual({ baseId: 'crop_spinach', grade: 'special' });
    expect(parseProduceId('crop_spinach@gyeongbuk_pohang')).toEqual({ baseId: 'crop_spinach', grade: 'good' });
    expect(cropOfProduce('crop_spinach_nm@gyeongbuk_pohang')?.id).toBe(cropOfProduce('crop_spinach')?.id);
    expect(cropStartOfItem('crop_garlic@jeju_city')?.crop.id).toBe(cropStartOfItem('crop_garlic')?.crop.id);
    expect(rawEatStatus('crop_cherry_tomato@busan')?.kind).toBe(rawEatStatus('crop_cherry_tomato')?.kind);
    const p = packOfLoose('crop_cherry_tomato_sp@busan');
    expect(p?.packItemId).toBe('crop_cherry_tomato_pack_sp');
  });

  it('나물 볶음 이름은 도장 칸 나물도 알아본다', () => {
    const plain = namulVariantOf([{ ing: 'namul', units: 2, srcItemId: 'crop_gomchwi' }]);
    const sealed = namulVariantOf([{ ing: 'namul', units: 2, srcItemId: 'crop_gomchwi_sp@gangwon_sokcho' }]);
    expect(plain).toBe('veg_gomchwi');
    expect(sealed).toBe(plain);
  });
});
