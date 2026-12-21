import type * as core from './runtime-environment-managed-loftd-operations'
import { submitEnvironmentStoreCommand } from './runtime-environment-store-worker-client'

export async function addManagedLoftdEnvironment(
  ...args: Parameters<typeof core.addManagedLoftdEnvironment>
): Promise<ReturnType<typeof core.addManagedLoftdEnvironment>> {
  const reply = await submitEnvironmentStoreCommand({
    operation: 'addManagedLoftdEnvironment',
    args
  })
  if (reply.operation !== 'addManagedLoftdEnvironment') {
    throw new Error('Unexpected environment store response')
  }
  return reply.value
}

export async function removeManagedLoftdEnvironment(
  ...args: Parameters<typeof core.removeManagedLoftdEnvironment>
): Promise<ReturnType<typeof core.removeManagedLoftdEnvironment>> {
  const reply = await submitEnvironmentStoreCommand({
    operation: 'removeManagedLoftdEnvironment',
    args
  })
  if (reply.operation !== 'removeManagedLoftdEnvironment') {
    throw new Error('Unexpected environment store response')
  }
  return reply.value
}

export async function refreshManagedLoftdPairing(
  ...args: Parameters<typeof core.refreshManagedLoftdPairing>
): Promise<ReturnType<typeof core.refreshManagedLoftdPairing>> {
  const reply = await submitEnvironmentStoreCommand({
    operation: 'refreshManagedLoftdPairing',
    args
  })
  if (reply.operation !== 'refreshManagedLoftdPairing') {
    throw new Error('Unexpected environment store response')
  }
  return reply.value
}

export async function moveManagedLoftdLocalPort(
  ...args: Parameters<typeof core.moveManagedLoftdLocalPort>
): Promise<ReturnType<typeof core.moveManagedLoftdLocalPort>> {
  const reply = await submitEnvironmentStoreCommand({
    operation: 'moveManagedLoftdLocalPort',
    args
  })
  if (reply.operation !== 'moveManagedLoftdLocalPort') {
    throw new Error('Unexpected environment store response')
  }
  return reply.value
}

export async function recordManagedLoftdMigration(
  ...args: Parameters<typeof core.recordManagedLoftdMigration>
): Promise<ReturnType<typeof core.recordManagedLoftdMigration>> {
  const reply = await submitEnvironmentStoreCommand({
    operation: 'recordManagedLoftdMigration',
    args
  })
  if (reply.operation !== 'recordManagedLoftdMigration') {
    throw new Error('Unexpected environment store response')
  }
  return reply.value
}
