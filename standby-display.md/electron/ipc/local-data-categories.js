"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.categoryDefinitions = void 0;
exports.categoryTree = categoryTree;
exports.editCategory = editCategory;
exports.validateRowCategories = validateRowCategories;
const key = (name) => name.normalize("NFKC").trim().toLowerCase();
function categoryTree(rows, definitions) {
    const tree = definitions.map(item => ({ name: item.name, count: 0,
        children: item.children.map(name => ({ name, count: 0 })) }));
    const first = rows[0].indexOf("category_l1"), second = rows[0].indexOf("category_l2");
    if (first < 0 || second < 0)
        return tree;
    for (const row of rows.slice(1)) {
        const name = row[first], childName = row[second];
        if (!name)
            continue;
        let parent = tree.find(item => item.name === name);
        if (!parent) {
            parent = { name, count: 0, children: [] };
            tree.push(parent);
        }
        parent.count++;
        if (childName) {
            let child = parent.children.find(item => item.name === childName);
            if (!child) {
                child = { name: childName, count: 0 };
                parent.children.push(child);
            }
            child.count++;
        }
    }
    return tree.sort((a, b) => a.name.localeCompare(b.name, "zh-CN")).map(item => ({ ...item,
        children: item.children.sort((a, b) => a.name.localeCompare(b.name, "zh-CN")) }));
}
const categoryDefinitions = (tree) => tree.map(item => ({ name: item.name, children: item.children.map(child => child.name) }));
exports.categoryDefinitions = categoryDefinitions;
function editCategory(rows, tree, request) {
    if (!request || !["create", "rename", "delete"].includes(request.operation) || ![1, 2].includes(request.level)
        || typeof request.name !== "string")
        throw new Error("无效分类操作");
    const parent = request.level === 2 ? tree.find(item => item.name === request.parent) : undefined;
    if (request.level === 2 && !parent)
        throw new Error("请选择有效的一级分类");
    const siblings = parent ? parent.children : tree;
    const current = siblings.find(item => item.name === request.name);
    const name = request.operation === "create" ? request.name.trim() : request.newName?.trim();
    if (request.operation !== "delete") {
        if (!name || /[\r\n]/.test(name))
            throw new Error("分类名称不能为空或包含换行");
        if (siblings.some(item => key(item.name) === key(name) && (request.operation === "create" || item !== current)))
            throw new Error("同级分类名称已存在");
    }
    if (request.operation === "create") {
        if (parent)
            parent.children.push({ name: name, count: 0 });
        else
            tree.push({ name: name, count: 0, children: [] });
    }
    else {
        if (!current)
            throw new Error("分类不存在，请重新加载");
        if (request.operation === "delete") {
            if (current.count > 0)
                throw new Error("该分类仍有数据，不能删除");
            siblings.splice(siblings.indexOf(current), 1);
        }
        else {
            const first = rows[0].indexOf("category_l1"), second = rows[0].indexOf("category_l2");
            for (const row of rows.slice(1)) {
                if (request.level === 1 && row[first] === current.name)
                    row[first] = name;
                if (request.level === 2 && row[first] === parent.name && row[second] === current.name)
                    row[second] = name;
            }
            current.name = name;
        }
    }
    return (0, exports.categoryDefinitions)(tree);
}
function validateRowCategories(headers, values, tree) {
    const first = headers.indexOf("category_l1"), second = headers.indexOf("category_l2");
    if (first < 0 || second < 0)
        return;
    const parent = tree.find(item => item.name === values[first]);
    if (values[first] && !parent)
        throw new Error("一级分类不存在，请先在分类管理中新增");
    if (values[second] && !parent?.children.some(item => item.name === values[second]))
        throw new Error("二级分类不属于所选一级分类");
}
//# sourceMappingURL=local-data-categories.js.map