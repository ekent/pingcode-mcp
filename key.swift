import Foundation
import Security
let service = CommandLine.arguments.contains("--enterprise") ? "T3-PingCode-Enterprise" : "T3-PingCode-Local"
let q: [String:Any] = [kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:service,kSecAttrAccount as String:NSUserName()]
if CommandLine.arguments.last == "add" {
 let data = FileHandle.standardInput.readDataToEndOfFile()
 guard data.count > 16 else {exit(2)}
 let status = SecItemAdd(q.merging([kSecValueData as String:data]){a,_ in a} as CFDictionary,nil)
 if status != errSecSuccess {print(status);exit(1)}
} else {
 var out:CFTypeRef?
 guard SecItemCopyMatching(q.merging([kSecReturnData as String:true]){a,_ in a} as CFDictionary,&out) == errSecSuccess, let data = out as? Data else {exit(1)}
 FileHandle.standardOutput.write(data)
}
