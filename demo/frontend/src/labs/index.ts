// 实验目录。新增实验：写一个模块导出 LabDef，然后加到这个数组里。
import { command } from './lab-command'
import { lifecycle } from './lab-lifecycle'
import { mqtt5 } from './lab-mqtt5'
import { qosCompare } from './lab-qos-compare'
import { qosDup } from './lab-qos-dup'
import { retainWill } from './lab-retain-will'
import { security } from './lab-security'
import { session } from './lab-session'
import { shared } from './lab-shared'
import { weaknet } from './lab-weaknet'
import type { LabDef } from './types'

export const LABS: LabDef[] = [lifecycle, qosCompare, qosDup, session, retainWill, shared, mqtt5, security, weaknet, command]
export const labById = (id: string | undefined): LabDef | undefined => LABS.find((l) => l.id === id)
