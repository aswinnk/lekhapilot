import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { buildSampleWorkspace } from './sampleWorkspace';

export async function seedDemoWorkspace(uid: string): Promise<string> {
  const sample = buildSampleWorkspace(uid);
  const now = serverTimestamp();

  // Query existing businesses owned by this user via `list` (never call `getDoc`
  // on non-existent business IDs, because security rules reject null resource checks).
  let existingIds = new Set<string>();
  try {
    const snap = await getDocs(
      query(collection(db, 'businesses'), where('ownerId', '==', uid), limit(50))
    );
    existingIds = new Set(snap.docs.map((d) => d.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'businesses');
  }

  const missingBusinesses = sample.businesses.filter((biz) => !existingIds.has(biz.id));

  // Step 1: Commit new parent business documents first
  if (missingBusinesses.length > 0) {
    const bizBatch = writeBatch(db);
    for (const biz of missingBusinesses) {
      const { id, ...data } = biz;
      bizBatch.set(doc(db, 'businesses', id), {
        ...data,
        createdAt: now,
        updatedAt: now,
      });
    }
    try {
      await bizBatch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'businesses (seed batch 1)');
    }
  }

  // Step 2: Commit subcollections for newly added businesses and mark profile seeded
  const childBatch = writeBatch(db);
  for (const biz of missingBusinesses) {
    const id = biz.id;
    const invs = sample.invoicesByBusiness[id] ?? [];
    for (const inv of invs) {
      const { id: invId, ...invData } = inv;
      childBatch.set(doc(db, 'businesses', id, 'invoices', invId), {
        ...invData,
        createdAt: now,
        updatedAt: now,
      });
    }

    const txs = sample.transactionsByBusiness[id] ?? [];
    for (const tx of txs) {
      const { id: txId, ...txData } = tx;
      childBatch.set(doc(db, 'businesses', id, 'transactions', txId), {
        ...txData,
        createdAt: now,
        updatedAt: now,
      });
    }

    const fils = sample.filingsByBusiness[id] ?? [];
    for (const fil of fils) {
      const { id: filId, ...filData } = fil;
      childBatch.set(doc(db, 'businesses', id, 'filings', filId), {
        ...filData,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  const userRef = doc(db, 'users', uid);
  let userExists = false;
  try {
    const userSnap = await getDoc(userRef);
    userExists = userSnap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }

  if (userExists) {
    childBatch.update(userRef, {
      demoSeeded: true,
      updatedAt: now,
    });
  } else {
    childBatch.set(userRef, {
      uid,
      displayName: (auth.currentUser?.displayName || 'Merchant').slice(0, 120),
      email: (auth.currentUser?.email || '').slice(0, 180),
      preferredRole: 'vendor',
      preferredLanguage: 'hi-IN',
      demoSeeded: true,
      createdAt: now,
      updatedAt: now,
    });
  }

  try {
    await childBatch.commit();
    return missingBusinesses[0]?.id ?? sample.businesses[0]?.id ?? '';
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seedDemoWorkspace (child batch 2)');
  }
}
