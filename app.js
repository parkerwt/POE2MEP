(function () {
  // State
  let questData = [];
  let checkedState = {};
  let editMode = false;
  let collapsedActs = new Set();
  let collapsedMaps = new Set();
  let showCompletedTasks = new Set();
  let showCompletedMaps = new Set();
  let manuallyExpandedActs = new Set();
  let manuallyExpandedMaps = new Set();

  // Drag state
  let draggedMapIndex = null;
  let draggedTaskIndex = null;
  let dragSourceMapIdx = null;

  // Modal
  const modal = document.getElementById("editModal");
  const modalTitle = document.getElementById("modalTitle");
  const modalFields = document.getElementById("modalFields");
  let modalCallback = null;

  // Image Viewer
  const imageViewer = document.getElementById("imageViewer");
  const imageViewerImg = document.getElementById("imageViewerImg");
  const imageViewerTitle = document.getElementById("imageViewerTitle");
  let imageScale = 1;
  let isDragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let imageOffsetX = 0;
  let imageOffsetY = 0;

  // Storage keys
  const STORAGE_DATA_KEY = "poe2_final_data";
  const STORAGE_CHECK_KEY = "poe2_final_checked";
  const STORAGE_THEME_KEY = "poe2_theme";
  const STORAGE_EDIT_KEY = "poe2_edit_mode";

  // Transform data.json structure to app structure
  function transformData(rawData) {
    return rawData.map((chapter, chapterIdx) => ({
      act: chapter.chapter,
      bossStrategy: chapter.chapter_strategy || "",
      chapterBoss: chapter.chapter_boss || "",
      maps: (chapter.areas || []).map((area, areaIdx) => {
        // 地图名以name为主，name-cn为辅
        const mapName = area["name-cn"]
          ? `${area.name} / ${area["name-cn"]}`
          : area.name;
        // level作为推荐等级标签
        const level = area.level || 0;
        // map_strategy作为地图攻略
        const mapStrategy = area.map_strategy || "";

        // 使用 tasks 数组构建任务列表
        const tasks = (area.tasks || []).map((task, taskIdx) => {
          const result = {
            id: `c${chapterIdx + 1}m${areaIdx + 1}t${taskIdx + 1}`,
            description: task.task_name,
            tags: [],
            rewardTags: task.reward ? [task.reward] : [],
          };

          // 根据 priority 设置标签
          if (task.priority) {
            result.tags = [task.priority];
          }

          return result;
        });

        return {
          mapName: mapName,
          level: level,
          mapStrategy: mapStrategy,
          tasks: tasks,
          images: [],
          id: `c${chapterIdx + 1}m${areaIdx + 1}`,
        };
      }),
    }));
  }

  // Data functions
  async function loadData() {
    try {
      const stored = localStorage.getItem(STORAGE_DATA_KEY);
      if (stored) {
        questData = JSON.parse(stored);
      } else {
        // Load from data.json
        const response = await fetch("data.json");
        const rawData = await response.json();
        questData = transformData(rawData);
      }
    } catch (e) {
      console.error("Failed to load data:", e);
      questData = [];
    }
    try {
      checkedState = JSON.parse(localStorage.getItem(STORAGE_CHECK_KEY)) || {};
    } catch (e) {
      checkedState = {};
    }
    // Restore theme
    try {
      if (localStorage.getItem(STORAGE_THEME_KEY) === "light") {
        document.getElementById("themeCheckbox").checked = true;
        document.body.classList.add("light-theme");
      }
    } catch (e) {}
    // Restore edit mode
    try {
      if (localStorage.getItem(STORAGE_EDIT_KEY) === "true") {
        editMode = true;
        document.getElementById("editModeCheckbox").checked = true;
      }
    } catch (e) {}
  }

  function saveData() {
    try {
      localStorage.setItem(STORAGE_DATA_KEY, JSON.stringify(questData));
    } catch (e) {}
  }

  function saveChecks() {
    try {
      localStorage.setItem(STORAGE_CHECK_KEY, JSON.stringify(checkedState));
    } catch (e) {}
  }

  function generateId() {
    return (
      "id_" + Date.now() + "_" + Math.random().toString(36).substring(2, 10)
    );
  }

  // Auto collapse functions
  function applyInitialAutoCollapse() {
    questData.forEach((act, actIdx) => {
      const allTasks = act.maps.flatMap((m) => m.tasks);
      if (allTasks.length > 0 && allTasks.every((t) => checkedState[t.id])) {
        collapsedActs.add(actIdx);
      }
      act.maps.forEach((map, mapIdx) => {
        const mapKey = `${actIdx}_${mapIdx}`;
        if (
          map.tasks.length > 0 &&
          map.tasks.every((t) => checkedState[t.id])
        ) {
          collapsedMaps.add(mapKey);
        }
      });
    });
  }

  function applySmartAutoCollapse() {
    questData.forEach((act, actIdx) => {
      const allTasks = act.maps.flatMap((m) => m.tasks);
      if (
        allTasks.length > 0 &&
        allTasks.every((t) => checkedState[t.id]) &&
        !manuallyExpandedActs.has(actIdx)
      ) {
        collapsedActs.add(actIdx);
      }
      act.maps.forEach((map, mapIdx) => {
        const mapKey = `${actIdx}_${mapIdx}`;
        if (
          map.tasks.length > 0 &&
          map.tasks.every((t) => checkedState[t.id]) &&
          !manuallyExpandedMaps.has(mapKey)
        ) {
          collapsedMaps.add(mapKey);
        }
      });
    });
  }

  // Modal functions
  function showModal(title, fields, callback) {
    modalTitle.textContent = title;
    modalFields.innerHTML = "";
    fields.forEach((f) => {
      const label = document.createElement("label");
      label.textContent = f.label;
      modalFields.appendChild(label);
      if (f.type === "select") {
        const sel = document.createElement("select");
        sel.id = f.id;
        f.options.forEach((o) => {
          const opt = document.createElement("option");
          opt.value = o.value;
          opt.textContent = o.text;
          if (o.value === f.value) opt.selected = true;
          sel.appendChild(opt);
        });
        modalFields.appendChild(sel);
      } else if (f.type === "textarea") {
        const ta = document.createElement("textarea");
        ta.id = f.id;
        ta.value = f.value || "";
        modalFields.appendChild(ta);
      } else {
        const inp = document.createElement("input");
        inp.type = f.type || "text";
        inp.id = f.id;
        inp.value = f.value || "";
        modalFields.appendChild(inp);
      }
    });
    modal.classList.remove("hidden");
    modalCallback = callback;
    setTimeout(() => {
      const firstInput = modalFields.querySelector("input, textarea, select");
      if (firstInput) firstInput.focus();
    }, 100);
  }

  function hideModal() {
    modal.classList.add("hidden");
    modalCallback = null;
  }

  // Utility functions
  function calcProgress(tasks) {
    if (!tasks.length) return 0;
    return Math.round(
      (tasks.filter((t) => checkedState[t.id]).length / tasks.length) * 100,
    );
  }

  function updateGlobalProgress() {
    // Calculate progress from data for consistency with act/map progress
    let totalTasks = 0;
    let checkedTasks = 0;
    questData.forEach((act) => {
      act.maps.forEach((map) => {
        totalTasks += map.tasks.length;
        checkedTasks += map.tasks.filter((t) => checkedState[t.id]).length;
      });
    });
    const percent = totalTasks
      ? Math.round((checkedTasks / totalTasks) * 100)
      : 0;
    document.getElementById("globalProgress").value = percent;
    document.getElementById("progressPercent").textContent = percent + "%";
  }

  function escapeHtml(s) {
    return String(s).replace(
      /[&<>"]/g,
      (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[m],
    );
  }

  // Image Viewer Functions
  function showImageViewer(imageUrl, title) {
    imageViewerImg.src = imageUrl;
    imageViewerTitle.textContent = title || "地图图片";
    imageScale = 1;
    imageOffsetX = 0;
    imageOffsetY = 0;
    updateImageTransform();
    imageViewer.classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }

  function hideImageViewer() {
    imageViewer.classList.add("hidden");
    imageViewerImg.src = "";
    document.body.style.overflow = "";
    imageScale = 1;
    imageOffsetX = 0;
    imageOffsetY = 0;
  }

  function updateImageTransform() {
    imageViewerImg.style.transform = `translate(${imageOffsetX}px, ${imageOffsetY}px) scale(${imageScale})`;
  }

  function handleImageWheel(e) {
    e.preventDefault();
    const delta = e.deltaY > 0 ? 0.9 : 1.1;
    imageScale = Math.max(0.2, Math.min(5, imageScale * delta));
    updateImageTransform();
  }

  function handleImageMouseDown(e) {
    if (e.button !== 0) return;
    isDragging = true;
    dragStartX = e.clientX - imageOffsetX;
    dragStartY = e.clientY - imageOffsetY;
    imageViewer.querySelector(".image-viewer-content").style.cursor =
      "grabbing";
  }

  function handleImageMouseMove(e) {
    if (!isDragging) return;
    e.preventDefault();
    imageOffsetX = e.clientX - dragStartX;
    imageOffsetY = e.clientY - dragStartY;
    updateImageTransform();
  }

  function handleImageMouseUp() {
    isDragging = false;
    imageViewer.querySelector(".image-viewer-content").style.cursor = "grab";
  }

  // Handle image upload for a map
  function handleImageUpload(map, actIdx, mapIdx) {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (event) => {
        if (!map.images) map.images = [];
        map.images.push(event.target.result);
        saveData();
        renderAll();
      };
      reader.readAsDataURL(file);
    };
    input.click();
  }

  // Handle image delete for a map
  function handleImageDelete(map, imgIdx) {
    if (confirm("确定要删除这张图片吗？")) {
      if (map.images && map.images.length > imgIdx) {
        map.images.splice(imgIdx, 1);
        saveData();
        renderAll();
      }
    }
  }

  // Drag handlers
  function handleDragOver(e) {
    e.preventDefault();
    e.currentTarget.classList.add("drag-over");
  }

  function handleDragLeave(e) {
    e.currentTarget.classList.remove("drag-over");
  }

  // Click handlers
  function handleActHeaderClick(actIdx, e) {
    if (e.target.tagName === "BUTTON" || e.target.tagName === "INPUT") return;
    if (collapsedActs.has(actIdx)) {
      collapsedActs.delete(actIdx);
      const allTasks = questData[actIdx].maps.flatMap((m) => m.tasks);
      if (allTasks.length > 0 && allTasks.every((t) => checkedState[t.id])) {
        manuallyExpandedActs.add(actIdx);
      }
    } else {
      collapsedActs.add(actIdx);
      manuallyExpandedActs.delete(actIdx);
    }
    renderAll();
  }

  function handleMapHeaderClick(mapKey, actIdx, mapIdx, e) {
    if (e.target.tagName === "BUTTON" || e.target.tagName === "INPUT") return;
    if (collapsedMaps.has(mapKey)) {
      collapsedMaps.delete(mapKey);
      const map = questData[actIdx].maps[mapIdx];
      if (map.tasks.length > 0 && map.tasks.every((t) => checkedState[t.id])) {
        manuallyExpandedMaps.add(mapKey);
      }
    } else {
      collapsedMaps.add(mapKey);
      manuallyExpandedMaps.delete(mapKey);
    }
    renderAll();
  }

  // Render functions - 使用DocumentFragment优化性能
  function renderAll() {
    applySmartAutoCollapse();
    const container = document.getElementById("actContainer");
    const fragment = document.createDocumentFragment();

    questData.forEach((act, actIdx) => {
      const actSection = renderAct(act, actIdx);
      fragment.appendChild(actSection);
    });

    // 编辑模式：添加章节按钮
    if (editMode) {
      fragment.appendChild(renderAddActButton());
    }

    container.innerHTML = "";
    container.appendChild(fragment);
    updateGlobalProgress();
  }

  // 渲染单个章节
  function renderAct(act, actIdx) {
    const allActTasks = act.maps.flatMap((m) => m.tasks);
    const actProgress = calcProgress(allActTasks);
    const actDiv = document.createElement("div");
    actDiv.className = "act-section";

    // Act header
    const actHeader = document.createElement("div");
    actHeader.className = "act-header";
    const collapseIcon = document.createElement("span");
    collapseIcon.className = "collapse-icon";
    collapseIcon.textContent = collapsedActs.has(actIdx) ? "▶" : "▼";
    actHeader.appendChild(collapseIcon);
    const actTitleSpan = document.createElement("span");
    actTitleSpan.className = "act-title";
    actTitleSpan.innerHTML = `📖 ${escapeHtml(act.act)}`;
    const actProgressDiv = document.createElement("div");
    actProgressDiv.className = "act-progress";
    actProgressDiv.innerHTML = `<span>进度</span><progress value="${actProgress}" max="100"></progress><span>${actProgress}%</span>`;
    actTitleSpan.appendChild(actProgressDiv);
    actHeader.appendChild(actTitleSpan);

    if (editMode) {
      const editActBtn = document.createElement("button");
      editActBtn.className = "icon-btn";
      editActBtn.textContent = "✎";
      editActBtn.title = "编辑章节名";
      editActBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        showModal(
          "编辑章节",
          [{ label: "章节名", id: "actName", value: act.act }],
          (vals) => {
            act.act = vals.actName;
            saveData();
            renderAll();
          },
        );
      });
      actHeader.appendChild(editActBtn);

      const delActBtn = document.createElement("button");
      delActBtn.className = "icon-btn";
      delActBtn.textContent = "✕";
      delActBtn.title = "删除章节";
      delActBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (confirm(`确定要删除章节"${act.act}"及其所有内容吗？`)) {
          act.maps.forEach((m) =>
            m.tasks.forEach((t) => delete checkedState[t.id]),
          );
          questData.splice(actIdx, 1);
          saveData();
          saveChecks();
          renderAll();
        }
      });
      actHeader.appendChild(delActBtn);
    }

    actHeader.addEventListener("click", (e) => handleActHeaderClick(actIdx, e));
    actDiv.appendChild(actHeader);

    // Act content
    const actContent = document.createElement("div");
    actContent.className = "act-content";
    if (collapsedActs.has(actIdx)) actContent.classList.add("hidden");

    const bossDiv = document.createElement("div");
    bossDiv.className = "boss-strategy";
    bossDiv.innerHTML = `� 章节攻略: ${escapeHtml(act.bossStrategy || "暂无")}`;
    if (editMode) {
      const editBossBtn = document.createElement("button");
      editBossBtn.className = "icon-btn";
      editBossBtn.textContent = "✎";
      editBossBtn.title = "编辑章节攻略";
      editBossBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        showModal(
          "编辑章节攻略",
          [
            {
              label: "攻略",
              id: "boss",
              type: "textarea",
              value: act.bossStrategy || "",
            },
          ],
          (vals) => {
            act.bossStrategy = vals.boss;
            saveData();
            renderAll();
          },
        );
      });
      bossDiv.appendChild(editBossBtn);
    }
    actContent.appendChild(bossDiv);

    // Chapter Boss 攻略
    const chapterBossDiv = document.createElement("div");
    chapterBossDiv.className = "chapter-boss-strategy";
    chapterBossDiv.innerHTML = `👑 章节Boss: ${escapeHtml(act.chapterBoss || "暂无")}`;
    if (editMode) {
      const editChapterBossBtn = document.createElement("button");
      editChapterBossBtn.className = "icon-btn";
      editChapterBossBtn.textContent = "✎";
      editChapterBossBtn.title = "编辑章节Boss攻略";
      editChapterBossBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        showModal(
          "编辑章节Boss攻略",
          [
            {
              label: "Boss攻略",
              id: "chapterBoss",
              type: "textarea",
              value: act.chapterBoss || "",
            },
          ],
          (vals) => {
            act.chapterBoss = vals.chapterBoss;
            saveData();
            renderAll();
          },
        );
      });
      chapterBossDiv.appendChild(editChapterBossBtn);
    }
    actContent.appendChild(chapterBossDiv);

    // 查看已完成地图按钮
    const toggleCompletedBtn = document.createElement("button");
    toggleCompletedBtn.className = "toggle-completed-btn";
    const completedMapsCount = act.maps.filter(
      (map) =>
        map.tasks.length > 0 && map.tasks.every((t) => checkedState[t.id]),
    ).length;
    // 如果没有已完成地图，清除该章节的显示状态
    if (completedMapsCount === 0 && showCompletedMaps.has(actIdx)) {
      showCompletedMaps.delete(actIdx);
    }
    const isShowingCompleted = showCompletedMaps.has(actIdx);
    toggleCompletedBtn.textContent = isShowingCompleted
      ? "🔽 隐藏已完成地图"
      : "🔍 查看已完成地图";
    toggleCompletedBtn.style.display =
      completedMapsCount > 0 ? "block" : "none";
    toggleCompletedBtn.addEventListener("click", () => {
      if (showCompletedMaps.has(actIdx)) {
        showCompletedMaps.delete(actIdx);
      } else {
        showCompletedMaps.add(actIdx);
      }
      renderAll();
    });
    actContent.appendChild(toggleCompletedBtn);

    // Maps
    act.maps.forEach((map, mapIdx) => {
      // Auto-hide map if all tasks completed (unless showing completed)
      const isMapCompleted =
        map.tasks.length > 0 && map.tasks.every((t) => checkedState[t.id]);
      if (isMapCompleted && !showCompletedMaps.has(actIdx)) {
        return;
      }
      const mapKey = `${actIdx}_${mapIdx}`;
      const mapProgress = calcProgress(map.tasks);
      const mapGroup = document.createElement("div");
      mapGroup.className = "map-group";

      if (editMode) {
        mapGroup.draggable = true;
        mapGroup.addEventListener("dragstart", (e) => {
          draggedMapIndex = mapIdx;
          e.dataTransfer.setData("text/plain", "");
          e.dataTransfer.effectAllowed = "move";
        });
        mapGroup.addEventListener("dragover", handleDragOver);
        mapGroup.addEventListener("dragleave", handleDragLeave);
        mapGroup.addEventListener("drop", (e) => {
          e.preventDefault();
          e.currentTarget.classList.remove("drag-over");
          if (draggedMapIndex !== null && draggedMapIndex !== mapIdx) {
            const moved = act.maps.splice(draggedMapIndex, 1)[0];
            act.maps.splice(mapIdx, 0, moved);
            saveData();
            renderAll();
          }
          draggedMapIndex = null;
        });
      }

      const mapHeader = document.createElement("div");
      mapHeader.className = "map-header";
      const mapCollapseIcon = document.createElement("span");
      mapCollapseIcon.className = "collapse-icon";
      mapCollapseIcon.textContent = collapsedMaps.has(mapKey) ? "▶" : "▼";
      mapHeader.appendChild(mapCollapseIcon);

      // 地图名
      const mapNameSpan = document.createElement("span");
      mapNameSpan.innerHTML = `🗺️ ${escapeHtml(map.mapName)}`;
      mapHeader.appendChild(mapNameSpan);

      // 推荐等级标签
      if (map.level && map.level > 0) {
        const levelBadge = document.createElement("span");
        levelBadge.className = "level-badge";
        levelBadge.textContent = `Lv.${map.level}`;
        mapHeader.appendChild(levelBadge);
      }

      const mapProgressSpan = document.createElement("span");
      mapProgressSpan.className = "map-progress";
      mapProgressSpan.innerHTML = `<progress value="${mapProgress}" max="100"></progress> ${mapProgress}%`;
      mapHeader.appendChild(mapProgressSpan);

      // Map Images
      const imagesContainer = document.createElement("div");
      imagesContainer.className = "map-images-container";
      if (map.images && map.images.length > 0) {
        map.images.forEach((imgSrc, imgIdx) => {
          const imgWrapper = document.createElement("div");
          imgWrapper.className = "map-image-wrapper";
          const mapImg = document.createElement("img");
          mapImg.className = "map-image-thumb";
          mapImg.src = imgSrc;
          mapImg.alt = `${map.mapName} - ${imgIdx + 1}`;
          mapImg.addEventListener("click", (e) => {
            e.stopPropagation();
            showImageViewer(imgSrc, `${map.mapName} - ${imgIdx + 1}`);
          });
          imgWrapper.appendChild(mapImg);
          if (editMode) {
            const delImgBtn = document.createElement("button");
            delImgBtn.className = "image-delete-btn";
            delImgBtn.textContent = "&#x1F5D1;";
            delImgBtn.title = "删除图片";
            delImgBtn.addEventListener("click", (e) => {
              e.stopPropagation();
              handleImageDelete(map, imgIdx);
            });
            imgWrapper.appendChild(delImgBtn);
          }
          imagesContainer.appendChild(imgWrapper);
        });
      }
      if (editMode) {
        const imgPlaceholder = document.createElement("div");
        imgPlaceholder.className = "map-image-placeholder";
        imgPlaceholder.textContent = "&#x1F4F7; 添加图片";
        imgPlaceholder.addEventListener("click", (e) => {
          e.stopPropagation();
          handleImageUpload(map, actIdx, mapIdx);
        });
        imagesContainer.appendChild(imgPlaceholder);
      }
      if (imagesContainer.children.length > 0) {
        mapHeader.appendChild(imagesContainer);
      }

      mapHeader.addEventListener("click", (e) =>
        handleMapHeaderClick(mapKey, actIdx, mapIdx, e),
      );

      if (editMode) {
        const editMapBtn = document.createElement("button");
        editMapBtn.className = "icon-btn";
        editMapBtn.textContent = "✎";
        editMapBtn.title = "编辑地图名";
        editMapBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          showModal(
            "编辑地图",
            [{ label: "地图名", id: "mapName", value: map.mapName }],
            (vals) => {
              map.mapName = vals.mapName;
              saveData();
              renderAll();
            },
          );
        });
        mapHeader.appendChild(editMapBtn);

        const delMapBtn = document.createElement("button");
        delMapBtn.className = "icon-btn";
        delMapBtn.textContent = "✕";
        delMapBtn.title = "删除地图";
        delMapBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          if (confirm(`确定要删除地图"${map.mapName}"吗？`)) {
            map.tasks.forEach((t) => delete checkedState[t.id]);
            act.maps.splice(mapIdx, 1);
            saveData();
            saveChecks();
            renderAll();
          }
        });
        mapHeader.appendChild(delMapBtn);
      }
      mapGroup.appendChild(mapHeader);

      if (!collapsedMaps.has(mapKey)) {
        // 地图攻略
        const stratDiv = document.createElement("div");
        stratDiv.className = "map-strategy";
        stratDiv.innerHTML = `📝 地图攻略: ${escapeHtml(map.mapStrategy || "暂无")}`;
        if (editMode) {
          const editStratBtn = document.createElement("button");
          editStratBtn.className = "icon-btn";
          editStratBtn.textContent = "✎";
          editStratBtn.title = "编辑攻略";
          editStratBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            showModal(
              "编辑攻略",
              [
                {
                  label: "攻略",
                  id: "strat",
                  type: "textarea",
                  value: map.mapStrategy || "",
                },
              ],
              (vals) => {
                map.mapStrategy = vals.strat;
                saveData();
                renderAll();
              },
            );
          });
          stratDiv.appendChild(editStratBtn);
        }
        mapGroup.appendChild(stratDiv);

        const taskList = document.createElement("ul");
        taskList.className = "task-list";
        const activeTasks = [];
        const completedTasks = [];
        map.tasks.forEach((t, idx) =>
          checkedState[t.id]
            ? completedTasks.push({ t, idx })
            : activeTasks.push({ t, idx }),
        );

        const renderTask = (task, tIdx) => {
          const li = document.createElement("li");
          li.className = "task-item";
          if (editMode) {
            li.draggable = true;
            li.addEventListener("dragstart", (e) => {
              draggedTaskIndex = tIdx;
              dragSourceMapIdx = mapIdx;
              e.dataTransfer.setData("text/plain", "");
              e.dataTransfer.effectAllowed = "move";
            });
            li.addEventListener("dragover", handleDragOver);
            li.addEventListener("dragleave", handleDragLeave);
            li.addEventListener("drop", (e) => {
              e.preventDefault();
              e.currentTarget.classList.remove("drag-over");
              if (
                draggedTaskIndex !== null &&
                dragSourceMapIdx === mapIdx &&
                draggedTaskIndex !== tIdx
              ) {
                const moved = map.tasks.splice(draggedTaskIndex, 1)[0];
                map.tasks.splice(tIdx, 0, moved);
                saveData();
                renderAll();
              }
              draggedTaskIndex = null;
              dragSourceMapIdx = null;
            });
          }

          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.className = "task-checkbox";
          cb.checked = !!checkedState[task.id];
          cb.setAttribute("aria-label", task.description);
          cb.addEventListener("change", () => {
            cb.checked
              ? (checkedState[task.id] = true)
              : delete checkedState[task.id];
            saveChecks();
            renderAll();
          });

          const labelSpan = document.createElement("span");
          labelSpan.className = "task-label";
          if (cb.checked) labelSpan.classList.add("completed-text");
          labelSpan.appendChild(document.createTextNode(task.description));

          (task.tags || []).forEach((tag) => {
            const badge = document.createElement("span");
            badge.className = "badge";
            if (tag === "必做") badge.classList.add("must");
            else if (tag === "选做") badge.classList.add("optional");
            else if (tag === "主线" || tag === "★★★")
              badge.classList.add("main-quest");
            badge.textContent = tag;
            labelSpan.appendChild(badge);
          });

          const rewardDiv = document.createElement("span");
          rewardDiv.className = "reward-area";
          (task.rewardTags || []).forEach((r) => {
            const rb = document.createElement("span");
            rb.className = "badge reward-badge";
            rb.textContent = `🏆 ${r}`;
            rewardDiv.appendChild(rb);
          });

          li.appendChild(cb);
          li.appendChild(labelSpan);
          li.appendChild(rewardDiv);

          if (editMode) {
            const editBtn = document.createElement("button");
            editBtn.className = "icon-btn";
            editBtn.textContent = "✎";
            editBtn.title = "编辑任务";
            editBtn.addEventListener("click", (e) => {
              e.stopPropagation();
              showModal(
                "编辑任务",
                [
                  { label: "描述", id: "desc", value: task.description },
                  {
                    label: "标签(中文逗号分隔)",
                    id: "tags",
                    value: (task.tags || []).join("，"),
                  },
                  {
                    label: "奖励标签(中文逗号分隔)",
                    id: "rewardTags",
                    value: (task.rewardTags || []).join("，"),
                  },
                ],
                (vals) => {
                  task.description = vals.desc;
                  task.tags = vals.tags
                    .split(/[,，]/)
                    .map((s) => s.trim())
                    .filter((s) => s);
                  task.rewardTags = vals.rewardTags
                    .split(/[,，]/)
                    .map((s) => s.trim())
                    .filter((s) => s);
                  saveData();
                  renderAll();
                },
              );
            });
            li.appendChild(editBtn);

            const delBtn = document.createElement("button");
            delBtn.className = "icon-btn";
            delBtn.textContent = "✕";
            delBtn.title = "删除任务";
            delBtn.addEventListener("click", (e) => {
              e.stopPropagation();
              if (confirm("确定要删除此任务吗？")) {
                delete checkedState[task.id];
                map.tasks.splice(tIdx, 1);
                saveData();
                saveChecks();
                renderAll();
              }
            });
            li.appendChild(delBtn);
          }
          return li;
        };

        activeTasks.forEach(({ t, idx }) =>
          taskList.appendChild(renderTask(t, idx)),
        );
        if (completedTasks.length) {
          const toggleKey = `completed_${actIdx}_${mapIdx}`;
          const show = showCompletedTasks.has(toggleKey);
          const toggleBtn = document.createElement("button");
          toggleBtn.className = "toggle-completed-btn";
          toggleBtn.textContent = show
            ? `🔽 隐藏已完成 (${completedTasks.length})`
            : `🔼 显示已完成 (${completedTasks.length})`;
          toggleBtn.addEventListener("click", () => {
            showCompletedTasks.has(toggleKey)
              ? showCompletedTasks.delete(toggleKey)
              : showCompletedTasks.add(toggleKey);
            renderAll();
          });
          taskList.appendChild(toggleBtn);
          if (show)
            completedTasks.forEach(({ t, idx }) =>
              taskList.appendChild(renderTask(t, idx)),
            );
        }
        mapGroup.appendChild(taskList);

        if (editMode) {
          const addTaskBtn = document.createElement("button");
          addTaskBtn.className = "add-btn";
          addTaskBtn.textContent = "+ 添加任务";
          addTaskBtn.addEventListener("click", () =>
            showModal(
              "添加任务",
              [
                { label: "描述", id: "desc", value: "" },
                { label: "标签(中文逗号)", id: "tags", value: "必做" },
                { label: "奖励标签(中文逗号)", id: "rewardTags", value: "" },
              ],
              (vals) => {
                map.tasks.push({
                  id: generateId(),
                  description: vals.desc || "新任务",
                  tags: vals.tags
                    .split(/[,，]/)
                    .map((s) => s.trim())
                    .filter((s) => s),
                  rewardTags: vals.rewardTags
                    .split(/[,，]/)
                    .map((s) => s.trim())
                    .filter((s) => s),
                });
                saveData();
                renderAll();
              },
            ),
          );
          mapGroup.appendChild(addTaskBtn);
        }
      }
      actContent.appendChild(mapGroup);
    });

    if (editMode) {
      const addMapBtn = document.createElement("button");
      addMapBtn.className = "add-btn";
      addMapBtn.textContent = "+ 添加地图";
      addMapBtn.addEventListener("click", () =>
        showModal(
          "添加地图",
          [{ label: "地图名", id: "mapName", value: "" }],
          (vals) => {
            act.maps.push({
              mapName: vals.mapName || "新地图",
              mapStrategy: "",
              tasks: [],
            });
            saveData();
            renderAll();
          },
        ),
      );
      actContent.appendChild(addMapBtn);
    }
    actDiv.appendChild(actContent);
    return actDiv;
  }

  // 渲染添加章节按钮
  function renderAddActButton() {
    const addActBtn = document.createElement("button");
    addActBtn.className = "add-btn";
    addActBtn.style.marginTop = "8px";
    addActBtn.textContent = "+ 添加章节";
    addActBtn.addEventListener("click", () =>
      showModal(
        "添加章节",
        [{ label: "章节名", id: "actName", value: "" }],
        (vals) => {
          questData.push({
            act: vals.actName || "新章节",
            bossStrategy: "",
            maps: [],
          });
          saveData();
          renderAll();
        },
      ),
    );
    return addActBtn;
  }

  // Event listeners
  document.getElementById("modalSave").addEventListener("click", () => {
    if (!modalCallback) return;
    const vals = {};
    modalFields
      .querySelectorAll("input, select, textarea")
      .forEach((el) => (vals[el.id] = el.value));
    modalCallback(vals);
    hideModal();
  });

  document.getElementById("modalCancel").addEventListener("click", hideModal);
  window.addEventListener("click", (e) => {
    if (e.target === modal) hideModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !modal.classList.contains("hidden")) hideModal();
  });

  // Image Viewer Event Listeners
  document
    .getElementById("imageViewerClose")
    .addEventListener("click", hideImageViewer);
  imageViewer.addEventListener("click", (e) => {
    if (
      e.target === imageViewer ||
      e.target.classList.contains("image-viewer-content")
    ) {
      hideImageViewer();
    }
  });
  imageViewerImg.addEventListener("wheel", handleImageWheel);
  imageViewerImg.addEventListener("mousedown", handleImageMouseDown);
  imageViewer
    .querySelector(".image-viewer-content")
    .addEventListener("mousemove", handleImageMouseMove);
  imageViewer
    .querySelector(".image-viewer-content")
    .addEventListener("mouseup", handleImageMouseUp);
  imageViewer
    .querySelector(".image-viewer-content")
    .addEventListener("mouseleave", handleImageMouseUp);

  // Edit mode toggle
  const resetDataBtn = document.getElementById("resetDataBtn");
  document
    .getElementById("editModeCheckbox")
    .addEventListener("change", (e) => {
      editMode = e.target.checked;
      try {
        localStorage.setItem(STORAGE_EDIT_KEY, String(editMode));
      } catch (e) {}
      resetDataBtn.classList.toggle("hidden", !editMode);
      renderAll();
    });
  // Initialize reset data button visibility
  resetDataBtn.classList.toggle("hidden", !editMode);

  // Reset data button
  resetDataBtn.addEventListener("click", async () => {
    if (
      confirm(
        "确定要重置所有地图数据吗？这将恢复默认地图列表，自定义修改会丢失！",
      )
    ) {
      try {
        localStorage.removeItem(STORAGE_DATA_KEY);
        const response = await fetch("data.json");
        const rawData = await response.json();
        questData = transformData(rawData);
        checkedState = {};
        localStorage.removeItem(STORAGE_CHECK_KEY);
        collapsedActs.clear();
        collapsedMaps.clear();
        manuallyExpandedActs.clear();
        manuallyExpandedMaps.clear();
        showCompletedTasks.clear();
        showCompletedMaps.clear();
        renderAll();
        alert("地图数据已重置为默认值！");
      } catch (e) {
        alert("重置失败：" + e.message);
      }
    }
  });

  // Theme toggle
  document.getElementById("themeCheckbox").addEventListener("change", (e) => {
    const isLight = e.target.checked;
    document.body.classList.toggle("light-theme", isLight);
    try {
      localStorage.setItem(STORAGE_THEME_KEY, isLight ? "light" : "dark");
    } catch (e) {}
  });

  // Reset button
  document.getElementById("resetAllBtn").addEventListener("click", () => {
    if (confirm("确定要清除所有任务的勾选状态吗？此操作不可恢复。")) {
      checkedState = {};
      manuallyExpandedActs.clear();
      manuallyExpandedMaps.clear();
      collapsedActs.clear();
      collapsedMaps.clear();
      saveChecks();
      renderAll();
    }
  });

  // Initialize
  async function init() {
    await loadData();
    applyInitialAutoCollapse();
    renderAll();
  }
  init();
})();
