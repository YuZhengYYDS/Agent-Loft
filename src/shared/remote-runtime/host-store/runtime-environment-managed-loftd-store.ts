import type * as core from './runtime-environment-managed-loftd-operations'
import { submitEnvironmentStoreCommand } from './runtime-environment-store-worker-client'

export async function addManagedLoftdEnvironment(
  ...args: Parameters<typeof core.addManagedLoftdEnvironment>
): Promise<ReturnType<typeof core.addManagedLoftdEnvironment>> {
  const reply = await submitEnvironmentStoreCommand({
    operation: 'addManagedOrcadEnvironment',
    args
  })
  if (reply.operation !== 'addManagedOrcadEnvironment') {
    throw new Error('Unexpected environment store response')
  }
  return reply.value
}

export async function removeManagedLoftdEnvironment(
  ...args: Parameters<typeof core.removeManagedLoftdEnvironment>
): Promise<ReturnType<typeof core.removeManagedLoftdEnvironment>> {
  const reply = await submitEnvironmentStoreCommand({
    operation: 'removeManagedOrcadEnvironment',
    args
  })
  if (reply.operation !== 'removeManagedOrcadEnvironment') {
    throw new Error('Unexpected environment store response')
  }
  return reply.value
}

export async function refreshManagedLoftdPairing(
  ...args: Parameters<typeof core.refreshManagedLoftdPairing>
): Promise<ReturnType<typeof core.refreshManagedLoftdPairing>> {
  const reply = await submitEnvironmentStoreCommand({
    operation: 'refreshManagedOrcadPairing',
    args
  })
  if (reply.operation !== 'refreshManagedOrcadPairing') {
    throw new Error('Unexpected environment store response')
  }
  return reply.value
}

export async function moveManagedLoftdLocalPort(
  ...args: Parameters<typeof core.moveManagedLoftdLocalPort>
): Promise<ReturnType<typeof core.moveManagedLoftdLocalPort>> {
  const reply = await submitEnvironmentStoreCommand({
    operation: 'moveManagedOrcadLocalPort',
    args
  })
  if (reply.operation !== 'moveManagedOrcadLocalPort') {
    throw new Error('Unexpected environment store response')
  }
  return reply.value
}

export async function recordManagedLoftdMigration(
  ...args: Parameters<typeof core.recordManagedLoftdMigration>
): Promise<ReturnType<typeof core.recordManagedLoftdMigration>> {
  const reply = await submitEnvironmentStoreCommand({
    operation: 'recordManagedOrcadMigration',
    args
  })
  if (reply.operation !== 'recordManagedOrcadMigration') {
    throw new Error('Unexpected environment store response')
  }
  return reply.value
}
