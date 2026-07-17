/**
 * Firestore API facade — uses localStorage mock when Firebase is not configured.
 */
import { isMockMode } from '@/lib/mockMode';
import * as local from '@/lib/localFirestore';
import * as real from 'firebase/firestore';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyFn = (...args: any[]) => any;

function bridge(localFn: AnyFn, realFn: AnyFn): AnyFn {
  return (...args: unknown[]) => (isMockMode() ? localFn(...args) : realFn(...args));
}

export const collection = bridge(local.collection, real.collection);
export const doc = bridge(local.doc, real.doc);
export const getDoc = bridge(local.getDoc, real.getDoc);
export const getDocs = bridge(local.getDocs, real.getDocs);
export const setDoc = bridge(local.setDoc, real.setDoc);
export const updateDoc = bridge(local.updateDoc, real.updateDoc);
export const addDoc = bridge(local.addDoc, real.addDoc);
export const deleteDoc = bridge(local.deleteDoc, real.deleteDoc);
export const onSnapshot = bridge(local.onSnapshot, real.onSnapshot);
export const query = bridge(local.query, real.query);
export const orderBy = bridge(local.orderBy, real.orderBy);
export const where = bridge(local.where, real.where);
export const limit = bridge(local.limit, real.limit);
export const serverTimestamp = bridge(local.serverTimestamp, real.serverTimestamp);
export const writeBatch = bridge(local.writeBatch, real.writeBatch);

export type DocumentData = real.DocumentData;
export type FirestoreError = real.FirestoreError;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type DocumentReference = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Query = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type QuerySnapshot = any;
