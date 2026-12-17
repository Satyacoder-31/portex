import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createSessionForUser } from '@/lib/server/authService';
import { readPlatformDb } from '@/lib/server/platformStore';

// Minimal valid 1x1 PNG bytes
const VALID_PNG_BYTES = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

// Minimal valid JPEG SOI + APP0 header bytes
const VALID_JPEG_BYTES = Buffer.from('ffd8ffe000104a46494600010101004800480000ffd9', 'hex');

// Minimal valid WEBP RIFF header bytes
const VALID_WEBP_BYTES = Buffer.from('524946461a00000057454250565038200e0000001000009d012a01000100', 'hex');

test('Common Profile & Buyer Profile unified account CRUD + input validation', async () => {
  const { GET: profileGet, PATCH: profilePatch } = await import('@/app/api/profile/route');
  const db = readPlatformDb();
  const buyer = db.users.find(u => u.id === 'usr_buyer_99')!;
  const { signedToken } = createSessionForUser(buyer);

  // Unauthenticated access rejected
  const unauthRes = await profileGet(new Request('http://localhost/api/profile'));
  assert.equal(unauthRes.status, 401);

  // Authenticated GET returns unified Common + auto-provisioned Buyer profile
  const getRes = await profileGet(
    new Request('http://localhost/api/profile', {
      headers: { cookie: `portex_session=${signedToken}` },
    })
  );
  assert.equal(getRes.status, 200);
  const getBody = await getRes.json();
  assert.equal(getBody.commonProfile.userId, buyer.id);
  assert.equal(getBody.buyerProfile.userId, buyer.id);

  // Validation rejects invalid PIN code
  const badPinRes = await profilePatch(
    new Request('http://localhost/api/profile', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        cookie: `portex_session=${signedToken}`,
      },
      body: JSON.stringify({
        section: 'common',
        fullName: 'Krishna Verma',
        email: buyer.email,
        mobile: buyer.phone,
        city: 'Lucknow',
        state: 'Uttar Pradesh',
        pincode: '12AB',
      }),
    })
  );
  assert.equal(badPinRes.status, 400);

  // Valid common profile update persists all fields
  const patchCommonRes = await profilePatch(
    new Request('http://localhost/api/profile', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        cookie: `portex_session=${signedToken}`,
      },
      body: JSON.stringify({
        section: 'common',
        fullName: 'Krishna K. Verma',
        email: buyer.email,
        mobile: '+91 98765 43210',
        gender: 'MALE',
        dateOfBirth: '1996-05-14',
        city: 'Lucknow',
        state: 'Uttar Pradesh',
        pincode: '226024',
        address: 'Sector I, Aliganj, Lucknow',
      }),
    })
  );
  assert.equal(patchCommonRes.status, 200);
  const commonBody = await patchCommonRes.json();
  assert.equal(commonBody.commonProfile.fullName, 'Krishna K. Verma');
  assert.equal(commonBody.commonProfile.gender, 'MALE');
  assert.equal(commonBody.commonProfile.pincode, '226024');

  // Update Buyer profile independently
  const patchBuyerRes = await profilePatch(
    new Request('http://localhost/api/profile', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        cookie: `portex_session=${signedToken}`,
      },
      body: JSON.stringify({
        section: 'buyer',
        displayName: 'Krishna Buyer Hub',
        preferredCity: 'Kanpur',
      }),
    })
  );
  assert.equal(patchBuyerRes.status, 200);
  const buyerBody = await patchBuyerRes.json();
  assert.equal(buyerBody.buyerProfile.displayName, 'Krishna Buyer Hub');
  assert.equal(buyerBody.buyerProfile.preferredCity, 'Kanpur');
});

test('Delivery Addresses CRUD, default selection, and strict ownership enforcement', async () => {
  const { POST: addrPost, PATCH: addrPatch, DELETE: addrDelete } = await import(
    '@/app/api/profile/addresses/route'
  );
  const db = readPlatformDb();
  const userA = db.users.find(u => u.id === 'usr_buyer_99')!;
  const userB = db.users.find(u => u.id === 'usr_seller_02')!;
  const { signedToken: tokenA } = createSessionForUser(userA);
  const { signedToken: tokenB } = createSessionForUser(userB);

  const addRes = await addrPost(
    new Request('http://localhost/api/profile/addresses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: `portex_session=${tokenA}` },
      body: JSON.stringify({
        tag: 'Warehouse',
        recipientName: 'Krishna Verma',
        mobile: '+91 98765 43210',
        addressLine: 'Plot 12, Gomti Nagar',
        city: 'Lucknow',
        state: 'Uttar Pradesh',
        pincode: '226010',
        isDefault: true,
      }),
    })
  );
  assert.equal(addRes.status, 201);
  const added = await addRes.json();
  const addrId = added.addressId;
  assert.ok(addrId);
  assert.equal(added.buyerProfile.defaultAddressId, addrId);

  // User B must NOT be allowed to edit or delete User A's address
  const forbiddenPatch = await addrPatch(
    new Request('http://localhost/api/profile/addresses', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: `portex_session=${tokenB}` },
      body: JSON.stringify({ addressId: addrId, action: 'setDefault' }),
    })
  );
  assert.equal(forbiddenPatch.status, 403);

  const forbiddenDelete = await addrDelete(
    new Request(`http://localhost/api/profile/addresses?id=${addrId}`, {
      method: 'DELETE',
      headers: { cookie: `portex_session=${tokenB}` },
    })
  );
  assert.equal(forbiddenDelete.status, 403);

  // User A edits and deletes their own address cleanly
  const editRes = await addrPatch(
    new Request('http://localhost/api/profile/addresses', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: `portex_session=${tokenA}` },
      body: JSON.stringify({
        addressId: addrId,
        tag: 'Office',
        recipientName: 'Krishna Verma',
        mobile: '+91 98765 43210',
        addressLine: 'Suite 404, Cyber Heights',
        city: 'Lucknow',
        state: 'Uttar Pradesh',
        pincode: '226010',
      }),
    })
  );
  assert.equal(editRes.status, 200);
  const edited = await editRes.json();
  assert.equal(edited.addresses.find((a: any) => a.addressId === addrId)?.addressLine, 'Suite 404, Cyber Heights');

  const delRes = await addrDelete(
    new Request(`http://localhost/api/profile/addresses?id=${addrId}`, {
      method: 'DELETE',
      headers: { cookie: `portex_session=${tokenA}` },
    })
  );
  assert.equal(delRes.status, 200);
  const deletedBody = await delRes.json();
  assert.equal(deletedBody.addresses.some((a: any) => a.addressId === addrId), false);
});

test('Seller Profile activation on existing single account, edit, and public PII redaction', async () => {
  const { GET: sellerGet, POST: sellerPost, PATCH: sellerPatch } = await import(
    '@/app/api/profile/seller/route'
  );
  const db = readPlatformDb();
  const buyer = db.users.find(u => u.id === 'usr_buyer_99')!;
  const initialUserCount = db.users.length;
  const { signedToken } = createSessionForUser(buyer);

  // Activate seller functionality on existing buyer account
  const actRes = await sellerPost(
    new Request('http://localhost/api/profile/seller', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: `portex_session=${signedToken}` },
      body: JSON.stringify({
        sellerName: 'Krishna Merchant',
        shopName: 'Verma Tech Hub',
        description: 'Pre-owned laptops and verified audio gear.',
        businessEmail: 'sales@vermatech.in',
      }),
    })
  );
  assert.equal(actRes.status, 201);
  const actBody = await actRes.json();
  assert.equal(actBody.sellerProfile.userId, buyer.id);
  assert.equal(actBody.buyerProfile.userId, buyer.id);
  assert.equal(readPlatformDb().users.length, initialUserCount, 'Must NOT create duplicate user accounts');

  // Re-activating is idempotent and does not create duplicate seller rows
  const repeatAct = await sellerPost(
    new Request('http://localhost/api/profile/seller', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: `portex_session=${signedToken}` },
      body: JSON.stringify({ sellerName: 'Krishna Merchant' }),
    })
  );
  assert.equal(repeatAct.status, 200);
  assert.equal(
    readPlatformDb().sellers.filter(s => s.userId === buyer.id).length,
    1,
    'Exactly one seller profile per user'
  );

  // Edit seller info
  const editSellerRes = await sellerPatch(
    new Request('http://localhost/api/profile/seller', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', cookie: `portex_session=${signedToken}` },
      body: JSON.stringify({
        sellerName: 'Krishna Verified Store',
        shopName: 'Verma Curated Electronics',
        description: 'Verified electronics with Porter delivery.',
        contactNumber: '+91 98765 00011',
        businessEmail: 'support@vermatech.in',
        businessAddress: 'Shop 9, Hazratganj',
        city: 'Lucknow',
        state: 'Uttar Pradesh',
        pincode: '226001',
      }),
    })
  );
  assert.equal(editSellerRes.status, 200);
  const editBody = await editSellerRes.json();
  assert.equal(editBody.sellerProfile.shopName, 'Verma Curated Electronics');

  // Public seller profile MUST NOT expose private personal email, home address, PAN, or bank info
  const pubRes = await sellerGet(
    new Request(`http://localhost/api/profile/seller?sellerId=${encodeURIComponent(actBody.sellerProfile.sellerId)}`)
  );
  assert.equal(pubRes.status, 200);
  const pubBody = await pubRes.json();
  assert.equal(pubBody.publicSellerProfile.sellerName, 'Krishna Verified Store');
  assert.equal(pubBody.publicSellerProfile.email, undefined);
  assert.equal(pubBody.publicSellerProfile.panNumber, undefined);
  assert.equal(pubBody.publicSellerProfile.bankAccountNo, undefined);
  assert.notEqual(pubBody.publicSellerProfile.businessAddress, 'Sector I, Aliganj, Lucknow');
});

test('Independent Image Upload/Replace/Remove, Magic-Byte Validation, Traversal Block & CSRF Protection', async () => {
  const { POST: imgPost, DELETE: imgDelete } = await import('@/app/api/profile/images/route');
  const { GET: imgServe } = await import('@/app/api/profile/images/[folder]/[filename]/route');

  const db = readPlatformDb();
  const sellerUser = db.users.find(u => u.id === 'usr_seller_02')!;
  const { signedToken } = createSessionForUser(sellerUser);
  const originalListingImgs = [...(db.listings[0]?.images || [])];

  // 1. CSRF check blocks cross-site upload
  const csrfForm = new FormData();
  csrfForm.append('imageKind', 'USER_PROFILE');
  csrfForm.append('file', new File([new Uint8Array(VALID_PNG_BYTES)], 'avatar.png', { type: 'image/png' }));
  const csrfRes = await imgPost(
    new Request('http://localhost/api/profile/images', {
      method: 'POST',
      headers: {
        cookie: `portex_session=${signedToken}`,
        'sec-fetch-site': 'cross-site',
      },
      body: csrfForm,
    })
  );
  assert.equal(csrfRes.status, 403);

  // 2. Spoofed file (HTML bytes disguised with .png extension) rejected
  const spoofForm = new FormData();
  spoofForm.append('imageKind', 'USER_PROFILE');
  spoofForm.append(
    'file',
    new File([new TextEncoder().encode('<html><script>alert(1)</script></html>')], 'evil.png', {
      type: 'image/png',
    })
  );
  const spoofRes = await imgPost(
    new Request('http://localhost/api/profile/images', {
      method: 'POST',
      headers: { cookie: `portex_session=${signedToken}` },
      body: spoofForm,
    })
  );
  assert.equal(spoofRes.status, 400);

  // 3. Disallowed extension (.svg) rejected
  const svgForm = new FormData();
  svgForm.append('imageKind', 'USER_PROFILE');
  svgForm.append('file', new File([new TextEncoder().encode('<svg></svg>')], 'bad.svg', { type: 'image/svg+xml' }));
  const svgRes = await imgPost(
    new Request('http://localhost/api/profile/images', {
      method: 'POST',
      headers: { cookie: `portex_session=${signedToken}` },
      body: svgForm,
    })
  );
  assert.equal(svgRes.status, 400);

  // 3b. Oversized file rejected based on configurable limit
  const prevLimit = process.env.PORTEX_MAX_PROFILE_IMAGE_BYTES;
  process.env.PORTEX_MAX_PROFILE_IMAGE_BYTES = '1024';
  try {
    const bigBytes = new Uint8Array(2048);
    bigBytes.set(VALID_PNG_BYTES, 0);
    const bigForm = new FormData();
    bigForm.append('imageKind', 'USER_PROFILE');
    bigForm.append('file', new File([bigBytes], 'big.png', { type: 'image/png' }));
    const bigRes = await imgPost(
      new Request('http://localhost/api/profile/images', {
        method: 'POST',
        headers: { cookie: `portex_session=${signedToken}` },
        body: bigForm,
      })
    );
    assert.equal(bigRes.status, 413);
  } finally {
    if (prevLimit === undefined) delete process.env.PORTEX_MAX_PROFILE_IMAGE_BYTES;
    else process.env.PORTEX_MAX_PROFILE_IMAGE_BYTES = prevLimit;
  }

  // 4. Upload User Profile PNG, Seller Profile JPEG, and Shop Logo WEBP independently
  const uploadKind = async (kind: string, bytes: Buffer, name: string, mime: string) => {
    const fd = new FormData();
    fd.append('imageKind', kind);
    fd.append('file', new File([new Uint8Array(bytes)], name, { type: mime }));
    const res = await imgPost(
      new Request('http://localhost/api/profile/images', {
        method: 'POST',
        headers: { cookie: `portex_session=${signedToken}` },
        body: fd,
      })
    );
    assert.equal(res.status, 201);
    return res.json();
  };

  const userUpload = await uploadKind('USER_PROFILE', VALID_PNG_BYTES, 'me.png', 'image/png');
  const sellerUpload = await uploadKind('SELLER_PROFILE', VALID_JPEG_BYTES, 'seller.jpg', 'image/jpeg');
  const logoUpload = await uploadKind('SHOP_LOGO', VALID_WEBP_BYTES, 'logo.webp', 'image/webp');

  assert.ok(userUpload.storagePath.startsWith('uploads/profiles/'));
  assert.ok(sellerUpload.storagePath.startsWith('uploads/sellers/'));
  assert.ok(logoUpload.storagePath.startsWith('uploads/shop_logos/'));

  const dbAfter = readPlatformDb();
  const updatedUser = dbAfter.users.find(u => u.id === sellerUser.id)!;
  const updatedSeller = dbAfter.sellers.find(s => s.userId === sellerUser.id)!;

  assert.equal(updatedUser.avatarUrl, userUpload.imageUrl);
  assert.equal(updatedSeller.profilePhotoUrl, sellerUpload.imageUrl);
  assert.equal(updatedSeller.shopLogoUrl, logoUpload.imageUrl);
  assert.notEqual(updatedUser.avatarUrl, updatedSeller.profilePhotoUrl);
  assert.deepEqual(dbAfter.listings[0]?.images, originalListingImgs, 'Product images remain completely untouched');

  // 5. Serve uploaded image & block path traversal
  const parts = userUpload.imageUrl.split('/').slice(-2);
  const serveRes = await imgServe(new Request(`http://localhost${userUpload.imageUrl}`), {
    params: Promise.resolve({ folder: parts[0], filename: parts[1] }),
  });
  assert.equal(serveRes.status, 200);
  assert.equal(serveRes.headers.get('content-type'), 'image/png');

  const travRes = await imgServe(new Request('http://localhost/api/profile/images/profiles/..%2Fsecret.png'), {
    params: Promise.resolve({ folder: 'profiles', filename: '../secret.png' }),
  });
  assert.equal(travRes.status, 400);

  // 6. Removing Seller Profile image does NOT delete User image, Shop Logo, or User/Seller account
  const delSellerImg = await imgDelete(
    new Request('http://localhost/api/profile/images?imageKind=SELLER_PROFILE', {
      method: 'DELETE',
      headers: { cookie: `portex_session=${signedToken}` },
    })
  );
  assert.equal(delSellerImg.status, 200);
  const dbFinal = readPlatformDb();
  assert.equal(dbFinal.users.find(u => u.id === sellerUser.id)?.avatarUrl, userUpload.imageUrl);
  assert.equal(dbFinal.sellers.find(s => s.userId === sellerUser.id)?.profilePhotoUrl, '');
  assert.equal(dbFinal.sellers.find(s => s.userId === sellerUser.id)?.shopLogoUrl, logoUpload.imageUrl);

  // Cleanup test files created under uploads/
  for (const rel of [userUpload.storagePath, sellerUpload.storagePath, logoUpload.storagePath]) {
    const abs = path.join(process.cwd(), rel);
    if (fs.existsSync(abs)) fs.unlinkSync(abs);
  }
});
