extends SceneTree
## Builds the map from data/world_sandbox.json and data/scenery.json. Run it after changing either:
## godot --path godot -s res://tools/build_map.gd
## Not with --headless: without a window Godot loses the places of plants, grass and rails when it saves.


func _initialize() -> void:
	if DisplayServer.get_name() == "headless":
		push_error("Build the map without --headless, or it will have no plants, grass or rails")
		quit(1)
		return
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path("res://assets/world"))
	MapBuilder.build()
	print("Map saved to ", MapBuilder.SCENE)
	quit()
